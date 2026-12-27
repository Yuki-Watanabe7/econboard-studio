import { describe, expect, it } from 'vitest';
import { lineMap } from '../../game/__tests__/testUtils';
import { getScenario } from '../../game/scenarios';
import type { ScenarioGeography } from '../../game/schema';
import { PLAYER_COLORS, STATION_TYPE_STYLES } from '../constants';
import { FALLBACK_LINE_COLORS, LINE_GAP, badgeTextColor, buildRouteModel } from '../map/routeModel';
import { getScenarioAppearance } from '../scenery';

const tokyo = getScenario('tokyo-subway');
const appearance = getScenarioAppearance('tokyo-subway');
const model = buildRouteModel(
  tokyo.map,
  tokyo.geography,
  appearance.lineStyles,
  appearance.lineStubs,
);
const position = new Map(tokyo.map.stations.map((s) => [s.id, s.position]));
const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** 16進の色どうしの距離(RGB のユークリッド距離) */
function colorDistance(a: string, b: string): number {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

describe('東京地下鉄の路線表示', () => {
  it('13路線に重複しない色・記号・名前を付ける(色だけに頼らず記号で見分けられる)', () => {
    expect(model.lines).toHaveLength(13);
    expect(new Set(model.lines.map((l) => l.color)).size).toBe(13);
    expect(new Set(model.lines.map((l) => l.symbol)).size).toBe(13);
    expect(model.lines.map((l) => l.symbol).join('')).toBe('GMHTCYZNFAISE');
    for (const line of model.lines) {
      expect(line.name).toBe(line.id);
      expect(line.symbol).toMatch(/^[A-Z]$/);
      expect(appearance.lineStyles?.[line.id]?.color).toBe(line.color);
    }
  });

  it('路線色はプレイヤー色・駅種別の色と同じにしない', () => {
    const reserved = [...PLAYER_COLORS, ...Object.values(STATION_TYPE_STYLES).map((s) => s.color)];
    for (const line of model.lines) {
      for (const color of reserved) {
        expect(colorDistance(line.color.toLowerCase(), color.toLowerCase())).toBeGreaterThan(20);
      }
    }
  });

  it('路線記号の文字色は、路線色の上でコントラスト比の高い方(白/濃紺)を選ぶ', () => {
    expect(badgeTextColor('#e60012')).toBe('#ffffff');
    expect(badgeTextColor('#0079c2')).toBe('#ffffff');
    expect(badgeTextColor('#f39700')).toBe('#1d2238');
    expect(badgeTextColor('#f7e9a0')).toBe('#1d2238');
  });

  it('移動に使う接続の上だけに線を引き、全接続が路線か徒歩乗換のどちらかで描かれる', () => {
    const edgeIds = new Set(tokyo.map.edges.map((e) => e.id));
    for (const segment of model.segments) expect(edgeIds.has(segment.edgeId)).toBe(true);
    const drawn = new Set([
      ...model.segments.map((s) => s.edgeId),
      ...model.walkEdges.map((e) => e.id),
    ]);
    expect(drawn.size).toBe(tokyo.map.edges.length);
    expect(model.plainEdges).toEqual([]);
  });

  it('路線の駅順(実在駅→マス)の隣り合うマスはすべて接続として存在する', () => {
    const edges = new Set(tokyo.map.edges.map((e) => pair(e.fromStationId, e.toStationId)));
    for (const line of model.lines) {
      for (const squares of line.sections) {
        for (let i = 1; i < squares.length; i++) {
          expect(squares[i]).not.toBe(squares[i - 1]);
          expect(edges.has(pair(squares[i - 1], squares[i]))).toBe(true);
        }
      }
    }
  });

  it('徒歩乗換は別マスの公式乗換4組だけで、路線の線とは別に描く', () => {
    expect(model.walkEdges.map((e) => e.id).sort()).toEqual(
      ['E01-M08', 'G05-Y16', 'H08-Y18', 'H16-S08'].sort(),
    );
    const lineEdges = new Set(model.segments.map((s) => s.edgeId));
    for (const edge of model.walkEdges) expect(lineEdges.has(edge.id)).toBe(false);
  });

  it('同じ接続を通る複数路線は平行にずらし、重ならない', () => {
    const byEdge = new Map<string, typeof model.segments>();
    for (const s of model.segments) byEdge.set(s.edgeId, [...(byEdge.get(s.edgeId) ?? []), s]);
    const shared = [...byEdge.values()].filter((list) => list.length > 1);
    // 小竹向原〜池袋(有楽町線・副都心線)、目黒〜白金高輪(南北線・三田線)などの共用区間
    expect(shared.length).toBeGreaterThanOrEqual(15);
    for (const list of shared) {
      const offsets = list.map((s) => s.offset).sort((a, b) => a - b);
      expect(new Set(offsets).size).toBe(list.length);
      expect(offsets[1] - offsets[0]).toBeCloseTo(LINE_GAP);
      expect(offsets.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    }
    const ikebukuro = byEdge
      .get('M25-Y08')!
      .map((s) => s.lineId)
      .sort();
    expect(ikebukuro).toEqual(['副都心線', '有楽町線'].sort());
    const meguro = byEdge
      .get('N01-N02')!
      .map((s) => s.lineId)
      .sort();
    expect(meguro).toEqual(['三田線', '南北線'].sort());
  });

  it('丸ノ内線は本線と方南町支線の2区間を同じ路線として描き、支線の合流点を端として扱わない', () => {
    const marunouchi = model.lines.find((l) => l.id === '丸ノ内線')!;
    expect(marunouchi.sections).toHaveLength(2);
    const branch = marunouchi.sections[1];
    expect(branch[branch.length - 1]).toBe('M06');
    const termini = model.badges.filter((b) => b.lineId === '丸ノ内線' && b.kind === 'terminus');
    // 荻窪・池袋・方南町の3つ(中野坂上 M06 は合流点)
    expect(termini).toHaveLength(3);
  });

  it('大江戸線は環状部の折り返し(都庁前)を端にせず、光が丘だけを端とする', () => {
    const termini = model.badges.filter((b) => b.lineId === '大江戸線' && b.kind === 'terminus');
    expect(termini).toHaveLength(1);
    const hikarigaoka = position.get('E38')!;
    expect(Math.hypot(termini[0].x - hikarigaoka.x, termini[0].y - hikarigaoka.y)).toBeLessThan(60);
  });

  it('23区の外へ続く4つの端に「区外へ」の線を外向きに出す', () => {
    expect(model.stubs.map((s) => s.lineId).sort()).toEqual(
      ['副都心線', '新宿線', '有楽町線', '東西線'].sort(),
    );
    const ends: Record<string, [string, string]> = {
      東西線: ['T17', 'T16'],
      新宿線: ['S20', 'S19'],
      有楽町線: ['Y02', 'Y03'],
      副都心線: ['Y02', 'Y03'],
    };
    for (const stub of model.stubs) {
      const [end, inner] = ends[stub.lineId].map((id) => position.get(id)!);
      const outward = { x: end.x - inner.x, y: end.y - inner.y };
      const along = { x: stub.to.x - stub.from.x, y: stub.to.y - stub.from.y };
      expect(outward.x * along.x + outward.y * along.y).toBeGreaterThan(0);
      expect(stub.label).toBe('区外へ');
    }
  });

  it('同じ駅から同じ向きに出る端の記号は重ならないよう並べる', () => {
    const termini = model.badges.filter((b) => b.kind === 'terminus');
    for (let i = 0; i < termini.length; i++) {
      for (let j = i + 1; j < termini.length; j++) {
        const d = Math.hypot(termini[i].x - termini[j].x, termini[i].y - termini[j].y);
        expect(d, `${termini[i].key} / ${termini[j].key}`).toBeGreaterThan(15);
      }
    }
  });

  it('統合マスの構成駅と駅番号、マスを通る路線を引ける', () => {
    const members = model.membersByStation.get('C12')!;
    expect(members[0].id).toBe('C12');
    expect(members.map((m) => m.name)).toEqual(
      expect.arrayContaining(['新御茶ノ水', '淡路町', '小川町']),
    );
    expect(members.flatMap((m) => m.numbers.map((n) => n.number)).sort()).toEqual(
      ['C12', 'M19', 'S07'].sort(),
    );
    expect(model.linesByStation.get('C12')).toEqual(['丸ノ内線', '千代田線', '新宿線']);
    // 全マスに少なくとも1路線が通る(徒歩乗換だけのマスはない)
    for (const station of tokyo.map.stations) {
      expect(model.linesByStation.get(station.id)?.length ?? 0).toBeGreaterThan(0);
    }
    // 全実在駅がいずれかのマスの構成駅として引ける
    const listed = [...model.membersByStation.values()].flat().map((m) => m.id);
    expect(new Set(listed).size).toBe(tokyo.geography!.stations.length);
  });
});

describe('地理データのないシナリオ・未登録の路線', () => {
  it('地理データがなければ路線色を付けず、すべての接続を共通の線で描く', () => {
    const econopolis = getScenario('econopolis');
    const plain = buildRouteModel(econopolis.map, econopolis.geography);
    expect(plain.lines).toEqual([]);
    expect(plain.segments).toEqual([]);
    expect(plain.plainEdges).toHaveLength(econopolis.map.edges.length);
    expect(plain.badges).toEqual([]);
  });

  it('色の指定がない路線には予備の色と駅番号由来の記号を割り当てる', () => {
    const geography: ScenarioGeography = {
      stations: lineMap.stations.map((s) => ({
        id: 's-' + s.id,
        name: s.name,
        gameStationId: s.id,
        source: 'test',
      })),
      lineSections: [
        {
          lineId: '試験線',
          source: 'test',
          stops: ['A', 'B', 'C'].map((id, i) => ({
            stationId: 's-' + id,
            stationNumber: `Q0${i + 1}`,
          })),
        },
        {
          lineId: '番号なし線',
          source: 'test',
          stops: ['C', 'D'].map((id) => ({ stationId: 's-' + id, stationNumber: '1' })),
        },
      ],
      transfers: [],
    };
    const fallback = buildRouteModel(lineMap, geography);
    expect(fallback.lines.map((l) => [l.symbol, l.color])).toEqual([
      ['Q', FALLBACK_LINE_COLORS[0]],
      ['番', FALLBACK_LINE_COLORS[1]],
    ]);
    expect(fallback.segments).toHaveLength(3);
    expect(fallback.plainEdges).toEqual([]);
  });
});
