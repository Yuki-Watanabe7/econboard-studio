import { describe, expect, it } from 'vitest';
import { getReachableStations } from '../../game/rules/movement';
import { getScenario } from '../../game/scenarios';
import { boxesOverlap, estimateTextWidth, placeLabels, type LabelRequest } from '../map/labels';
import { markerRadius } from '../map/markers';
import { buildRouteModel } from '../map/routeModel';
import { buildSearchIndex, normalizeSearchText, searchStations } from '../map/search';
import {
  READABLE_SCALE,
  clampView,
  fitScale,
  isVisible,
  labelFontSize,
  markerScale,
  panBy,
  scaleBucket,
  scaleLimits,
  screenToMap,
  viewBoxOf,
  viewForPoints,
  viewNear,
  zoomAround,
} from '../map/viewport';
import { mapBounds } from '../scenery/geometry';

const viewport = { width: 1000, height: 700 };
const map = { width: 2880, height: 2562 };

describe('地図の表示範囲(パン・ズーム)', () => {
  it('全体表示の倍率は余白を除いた画面に地図が収まる値にする', () => {
    const fit = fitScale(map, viewport, 20);
    expect(fit).toBeCloseTo(Math.min(960 / 2880, 660 / 2562));
    const limits = scaleLimits(map, viewport);
    expect(limits.min).toBeLessThan(limits.fit);
    expect(limits.max).toBeGreaterThanOrEqual(2.4);
  });

  it('拡大・縮小しても指定した画面上の点の下にある地図上の点は動かない', () => {
    const view = { cx: 1200, cy: 900, scale: 0.8 };
    const point = { x: 230, y: 510 };
    const before = screenToMap(view, viewport, point);
    const zoomed = zoomAround(view, viewport, 1.6, point);
    const after = screenToMap(zoomed, viewport, point);
    expect(zoomed.scale).toBe(1.6);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('ドラッグした向きに地図が動き、viewBox は画面の大きさ ÷ 倍率になる', () => {
    const view = { cx: 1000, cy: 1000, scale: 2 };
    expect(panBy(view, 100, -50)).toEqual({ cx: 950, cy: 1025, scale: 2 });
    expect(viewBoxOf(view, viewport)).toEqual({ x: 750, y: 825, width: 500, height: 350 });
  });

  it('倍率を上下限に収め、地図の外へ行き過ぎないよう中心を制限する', () => {
    const limits = scaleLimits(map, viewport);
    expect(clampView({ cx: 0, cy: 0, scale: 99 }, map, viewport, limits).scale).toBe(limits.max);
    expect(clampView({ cx: 0, cy: 0, scale: 0.001 }, map, viewport, limits).scale).toBe(limits.min);
    const far = clampView({ cx: -5000, cy: 99999, scale: 1 }, map, viewport, limits);
    const box = viewBoxOf(far, viewport);
    expect(box.x).toBeGreaterThanOrEqual(-30);
    expect(box.y + box.height).toBeLessThanOrEqual(map.height + 30);
    // 地図より表示範囲が広い軸は中央に固定する
    const whole = clampView({ cx: 10, cy: 10, scale: limits.min }, map, viewport, limits);
    expect(whole.cx).toBe(map.width / 2);
    expect(whole.cy).toBe(map.height / 2);
  });

  it('点の集まりが収まる表示を作り、見えているかを判定できる', () => {
    const limits = scaleLimits(map, viewport);
    const points = [
      { x: 400, y: 300 },
      { x: 1600, y: 1300 },
    ];
    const view = viewForPoints(points, viewport, limits)!;
    for (const p of points) expect(isVisible(view, viewport, p, 40)).toBe(true);
    expect(isVisible(view, viewport, { x: 2800, y: 2500 })).toBe(false);
    expect(viewForPoints([], viewport, limits)).toBeNull();
  });

  it('起点の近くの候補から順に枠へ入れ、駅名が読める倍率より引かない(遠い候補は入れない)', () => {
    const tokyo = getScenario('tokyo-subway');
    const bounds = mapBounds(tokyo.map);
    const screen = { width: 1440, height: 560 };
    const limits = scaleLimits(bounds, screen);
    const position = (id: string) => tokyo.map.stations.find((s) => s.id === id)!.position;
    const start = tokyo.startStationId;
    // 大きな出目(トリプルダイス相当)では候補が地図じゅうに散らばる
    const candidates = getReachableStations(tokyo.map, start, 16).map(position);
    expect(viewForPoints([position(start), ...candidates], screen, limits)!.scale).toBeLessThan(
      READABLE_SCALE,
    );

    const near = viewNear(position(start), candidates, screen, limits);
    expect(near.view.scale).toBeGreaterThanOrEqual(READABLE_SCALE);
    expect(near.shown[0]).toEqual(position(start));
    expect(near.shown.length).toBeGreaterThan(1);
    expect(near.shown.length).toBeLessThan(candidates.length + 1);
    for (const p of near.shown) expect(isVisible(near.view, screen, p, 40)).toBe(true);
    // 入れたのは近い順の先頭から(入れなかった候補はどれも、入れた候補より遠い)
    const distance = (p: { x: number; y: number }) =>
      Math.hypot(p.x - position(start).x, p.y - position(start).y);
    const farthestShown = Math.max(...near.shown.map(distance));
    const left = candidates.filter((c) => !near.shown.includes(c));
    expect(Math.min(...left.map(distance))).toBeGreaterThanOrEqual(farthestShown);
  });

  it('候補がすべて入るなら寄せて見せ、入りきらないなら読める範囲でいちばん広く見せる', () => {
    const tokyo = getScenario('tokyo-subway');
    const screen = { width: 1440, height: 560 };
    const limits = scaleLimits(mapBounds(tokyo.map), screen);
    const position = (id: string) => tokyo.map.stations.find((s) => s.id === id)!.position;
    const start = position(tokyo.startStationId);
    const one = getReachableStations(tokyo.map, tokyo.startStationId, 1).map(position);
    const all = viewNear(start, one, screen, limits);
    expect(all.shown).toHaveLength(one.length + 1);
    expect(all.view.scale).toBeGreaterThan(READABLE_SCALE);

    const many = getReachableStations(tokyo.map, tokyo.startStationId, 6).map(position);
    const some = viewNear(start, many, screen, limits);
    expect(some.shown.length).toBeLessThan(many.length + 1);
    expect(some.view.scale).toBe(READABLE_SCALE);
    for (const p of some.shown) expect(isVisible(some.view, screen, p, 40)).toBe(true);

    // 地図全体が読める倍率で収まるマップ: 下限(limits.min)まで引き、端どうしの候補も入れる
    const small = { width: 815, height: 535 };
    const smallLimits = scaleLimits(small, { width: 1000, height: 500 });
    const corners = [
      { x: 30, y: 30 },
      { x: 790, y: 510 },
    ];
    const whole = viewNear({ x: 400, y: 260 }, corners, { width: 1000, height: 500 }, smallLimits);
    expect(whole.shown).toHaveLength(3);
    expect(whole.view.scale).toBeGreaterThanOrEqual(smallLimits.min);

    // 候補がなければ起点を中央に、読める倍率で見せる
    const alone = viewNear({ x: 1200, y: 900 }, [], screen, limits);
    expect(alone.view).toEqual({ cx: 1200, cy: 900, scale: READABLE_SCALE });
    expect(alone.shown).toHaveLength(1);
  });

  it('引いた表示ほど駅マークと駅名を大きくし、駅名は画面上で一定の大きさを保つ', () => {
    expect(markerScale(1.5)).toBe(1);
    expect(markerScale(0.5)).toBeGreaterThan(1);
    expect(markerScale(0.1)).toBe(1.7);
    for (const scale of [0.15, 0.25, 0.5, 1, 2]) {
      expect(labelFontSize(scale) * scale).toBeGreaterThanOrEqual(10.5 - 1e-9);
    }
    expect(scaleBucket(0.9)).toBeCloseTo(2 ** (Math.round(Math.log2(0.9) * 4) / 4));
  });
});

describe('駅名ラベルの配置', () => {
  const tokyo = getScenario('tokyo-subway');
  const requests = (scale: number): LabelRequest[] =>
    tokyo.map.stations.map((s) => ({
      id: s.id,
      text: s.name,
      x: s.position.x,
      y: s.position.y,
      radius: markerRadius(s) * markerScale(scale),
      priority: s.propertyIds.length > 0 ? 4 : 6,
    }));

  it('全角・半角で幅を見積もる', () => {
    expect(estimateTextWidth('銀座', 10)).toBe(20);
    expect(estimateTextWidth('G09', 10)).toBeCloseTo(18);
  });

  it('東京の原寸付近では197駅すべての駅名を重ならずに置ける(駅を省略しない)', () => {
    const placed = placeLabels(requests(1), labelFontSize(1));
    expect(placed.size).toBe(tokyo.map.stations.length);
    const boxes = [...placed.values()].map((p) => p.box);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(boxesOverlap(boxes[i], boxes[j])).toBe(false);
      }
    }
  });

  it('引いた表示では重なる駅名を間引き、必ず出す駅(選択中・現在地など)は残す', () => {
    const scale = 0.25;
    const list = requests(scale);
    const forced = ['M18', 'G09', 'E38'];
    for (const r of list) if (forced.includes(r.id)) Object.assign(r, { priority: 0, force: true });
    const placed = placeLabels(list, labelFontSize(scale));
    expect(placed.size).toBeLessThan(list.length);
    for (const id of forced) expect(placed.has(id)).toBe(true);
    // 間引いた後の駅名どうしは重ならない(必ず出す駅を除く)
    const free = [...placed.values()].filter((p) => !forced.includes(p.id));
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        expect(boxesOverlap(free[i].box, free[j].box)).toBe(false);
      }
    }
  });

  it('障害物(駅マーク・路線記号)を避けて別の位置に置く', () => {
    const request: LabelRequest = { id: 'a', text: '駅', x: 0, y: 0, radius: 10, priority: 0 };
    const below = placeLabels([request], 12).get('a')!;
    expect(below.anchor).toBe('middle');
    expect(below.y).toBeGreaterThan(0);
    // 下がふさがっていれば右へ
    const right = placeLabels([request], 12, [{ x: -30, y: 12, width: 60, height: 30 }]).get('a')!;
    expect(right.anchor).toBe('start');
    // 自分の駅マークの箱(id が同じ)は障害物として扱わない
    const own = placeLabels([request], 12, [{ id: 'a', x: -30, y: -30, width: 60, height: 60 }]);
    expect(own.get('a')!.anchor).toBe('middle');
  });
});

describe('駅検索', () => {
  const tokyo = getScenario('tokyo-subway');
  const model = buildRouteModel(tokyo.map, tokyo.geography);
  const index = buildSearchIndex(tokyo.map, model);

  it('表記ゆれ(全角英数字・ヶ/ケ・副名称の括弧)を吸収する', () => {
    expect(normalizeSearchText('Ｇ０９')).toBe('g09');
    expect(normalizeSearchText('市ヶ谷')).toBe(normalizeSearchText('市ケ谷'));
    expect(normalizeSearchText('押上〈スカイツリー前〉')).toBe('押上スカイツリー前');
  });

  it('マス名・構成駅名・駅番号のどれからでも駅マスを探せる', () => {
    expect(searchStations(index, '銀座')[0].entry.name).toBe('銀座');
    expect(searchStations(index, '銀座').map((h) => h.entry.name)).toContain('東銀座');
    const byMember = searchStations(index, '淡路町')[0];
    expect(byMember.entry.id).toBe('C12');
    expect(byMember.matched).toBe('淡路町');
    const byNumber = searchStations(index, 'm19')[0];
    expect(byNumber.entry.id).toBe('C12');
    expect(byNumber.matched).toBe('M19');
    expect(searchStations(index, '')).toEqual([]);
    expect(searchStations(index, 'zzz')).toEqual([]);
  });

  it('全197マスが名前で見つかる', () => {
    for (const station of tokyo.map.stations) {
      expect(searchStations(index, station.name, 200).some((h) => h.entry.id === station.id)).toBe(
        true,
      );
    }
  });

  it('地図の大きさは駅の位置から決まる(全体表示の基準)', () => {
    const bounds = mapBounds(tokyo.map);
    expect(bounds.width).toBeGreaterThan(Math.max(...tokyo.map.stations.map((s) => s.position.x)));
  });
});
