import type { ScenarioGeography } from '../../game/schema';
import type { GameMap, RouteEdge, StationId } from '../../game/types';
import type { Point } from '../scenery/geometry';

/** 路線の表示指定(シナリオの外観で与える)。symbol を省くと駅番号の英字から作る */
export interface LineStyle {
  color: string;
  symbol?: string;
}

/** 対象範囲の外へ線路が続く端(地図の端で途切れることを示す) */
export interface LineStub {
  lineId: string;
  /** 途切れる側の端の駅番号 */
  stationNumber: string;
  label: string;
}

export interface RouteLine {
  id: string;
  name: string;
  /** 路線記号(色に頼らず見分けるための文字) */
  symbol: string;
  color: string;
  /** 記号を路線色の上に置くときの文字色 */
  textColor: string;
  /** 区間ごとのゲームマスの並び(同じマスが続く所は1つにまとめる) */
  sections: StationId[][];
}

export interface LineSegment {
  key: string;
  lineId: string;
  edgeId: string;
  from: Point;
  to: Point;
  /** 同じ接続を複数路線が通るときの、中心線からのずれ */
  offset: number;
}

export interface LineBadge {
  key: string;
  lineId: string;
  x: number;
  y: number;
  /** terminus: 路線の端 / along: 長い区間の途中 */
  kind: 'terminus' | 'along';
}

export interface LineStubPath {
  key: string;
  lineId: string;
  from: Point;
  to: Point;
  label: string;
}

export interface MemberStation {
  id: string;
  name: string;
  numbers: { number: string; lineId: string }[];
}

export interface RouteModel {
  lines: RouteLine[];
  segments: LineSegment[];
  /** 路線の駅順にない、乗換だけで作られた接続(徒歩乗換) */
  walkEdges: RouteEdge[];
  /** どの路線にも属さない接続(地理データのないシナリオはすべてここ) */
  plainEdges: RouteEdge[];
  badges: LineBadge[];
  stubs: LineStubPath[];
  /** マスを通る路線 ID(路線の並び順) */
  linesByStation: Map<StationId, string[]>;
  /** マスを構成する実在駅と駅番号(代表駅が先頭) */
  membersByStation: Map<StationId, MemberStation[]>;
}

/** 平行に並べる路線どうしの間隔(盤面の論理座標) */
export const LINE_GAP = 7;
const TERMINUS_DISTANCE = 36;
const STUB_LENGTH = 44;
const BADGE_SPREAD = 22;
const ALONG_INTERVAL = 560;
const ALONG_MIN_SEGMENT = 80;

/** 外観に色の指定がない路線に順に割り当てる色(駅種別・プレイヤーの色と離した中間色) */
export const FALLBACK_LINE_COLORS = [
  '#3d6fb6',
  '#c2562f',
  '#3b8f5a',
  '#8a4fb0',
  '#b8892a',
  '#2c8c99',
  '#a53f6b',
  '#5d6b2f',
  '#6a5acd',
  '#9b5b34',
];

function pairKey(a: StationId, b: StationId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 文字色を決めるための相対輝度(sRGB) */
function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const INK = '#1d2238';

/** 白と濃紺のうち、路線色の上でコントラスト比が高い方を記号の文字色にする */
export function badgeTextColor(color: string): string {
  const l = luminance(color);
  const onWhite = 1.05 / (l + 0.05);
  const onInk = (l + 0.05) / (luminance(INK) + 0.05);
  return onWhite >= onInk ? '#ffffff' : INK;
}

function lineSymbol(lineId: string, firstNumber: string | undefined): string {
  const letters = firstNumber?.match(/^[A-Za-z]/)?.[0];
  return (letters ?? Array.from(lineId)[0] ?? '?').toUpperCase();
}

function unit(dx: number, dy: number): Point {
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * 地理データの路線区間(実在駅の駅順)をゲームマスに写し、路線ごとの色付きの線を組み立てる。
 * 移動に使う接続(map.edges)が正であり、線はその上にだけ引く。接続にない区間は描かない。
 * 地理データのないシナリオは、すべての接続を路線色のない線(plainEdges)として返す。
 */
export function buildRouteModel(
  map: GameMap,
  geography?: ScenarioGeography,
  styles: Record<string, LineStyle> = {},
  stubs: LineStub[] = [],
): RouteModel {
  const position = new Map(map.stations.map((s) => [s.id, s.position]));
  const edgeByPair = new Map(map.edges.map((e) => [pairKey(e.fromStationId, e.toStationId), e]));
  const squareOf = new Map(geography?.stations.map((s) => [s.id, s.gameStationId]) ?? []);

  // 路線(lineId)ごとに区間をまとめる。並びは地理データでの初出順
  const lines: RouteLine[] = [];
  for (const section of geography?.lineSections ?? []) {
    const squares: StationId[] = [];
    for (const stop of section.stops) {
      const square = squareOf.get(stop.stationId);
      if (square && squares[squares.length - 1] !== square) squares.push(square);
    }
    let line = lines.find((l) => l.id === section.lineId);
    if (!line) {
      const style = styles[section.lineId];
      const color =
        style?.color ?? FALLBACK_LINE_COLORS[lines.length % FALLBACK_LINE_COLORS.length];
      line = {
        id: section.lineId,
        name: section.lineId,
        symbol: style?.symbol ?? lineSymbol(section.lineId, section.stops[0]?.stationNumber),
        color,
        textColor: badgeTextColor(color),
        sections: [],
      };
      lines.push(line);
    }
    line.sections.push(squares);
  }

  // 接続ごとに通る路線を集める(同じ路線は1本として数える)
  const linesByEdge = new Map<string, string[]>();
  for (const line of lines) {
    for (const squares of line.sections) {
      for (let i = 1; i < squares.length; i++) {
        const edge = edgeByPair.get(pairKey(squares[i - 1], squares[i]));
        if (!edge) continue;
        const list = linesByEdge.get(edge.id) ?? [];
        if (!list.includes(line.id)) list.push(line.id);
        linesByEdge.set(edge.id, list);
      }
    }
  }
  const lineOrder = new Map(lines.map((l, i) => [l.id, i]));
  for (const list of linesByEdge.values()) {
    list.sort((a, b) => lineOrder.get(a)! - lineOrder.get(b)!);
  }

  /** 接続 a-b 上でのその路線の平行ずれ(a→b の左手方向を正とする法線ベクトル付き) */
  const offsetOn = (a: StationId, b: StationId, lineId: string) => {
    const edge = edgeByPair.get(pairKey(a, b));
    const list = edge ? (linesByEdge.get(edge.id) ?? []) : [];
    const index = Math.max(0, list.indexOf(lineId));
    const offset = (index - (list.length - 1) / 2) * LINE_GAP;
    if (!edge) return { offset: 0, normal: { x: 0, y: 0 } };
    const from = position.get(edge.fromStationId)!;
    const to = position.get(edge.toStationId)!;
    const d = unit(to.x - from.x, to.y - from.y);
    return { offset, normal: { x: -d.y, y: d.x } };
  };

  const segments: LineSegment[] = [];
  for (const edge of map.edges) {
    const list = linesByEdge.get(edge.id);
    if (!list) continue;
    const from = position.get(edge.fromStationId);
    const to = position.get(edge.toStationId);
    if (!from || !to) continue;
    list.forEach((lineId) => {
      const { offset, normal } = offsetOn(edge.fromStationId, edge.toStationId, lineId);
      const shift = { x: normal.x * offset, y: normal.y * offset };
      segments.push({
        key: `${lineId}:${edge.id}`,
        lineId,
        edgeId: edge.id,
        from: { x: from.x + shift.x, y: from.y + shift.y },
        to: { x: to.x + shift.x, y: to.y + shift.y },
        offset,
      });
    });
  }

  // 路線にない接続は、乗換で作られたもの(徒歩)とそれ以外に分ける
  const transferPairs = new Set(
    (geography?.transfers ?? []).map((t) =>
      pairKey(squareOf.get(t.fromStationId) ?? '', squareOf.get(t.toStationId) ?? ''),
    ),
  );
  const walkEdges: RouteEdge[] = [];
  const plainEdges: RouteEdge[] = [];
  for (const edge of map.edges) {
    if (linesByEdge.has(edge.id)) continue;
    if (transferPairs.has(pairKey(edge.fromStationId, edge.toStationId))) walkEdges.push(edge);
    else plainEdges.push(edge);
  }

  // 範囲外へ続く端: 駅番号 → マス
  const stubSquares = new Map<string, LineStub>();
  for (const stub of stubs) {
    const stop = geography?.lineSections
      .filter((s) => s.lineId === stub.lineId)
      .flatMap((s) => s.stops)
      .find((p) => p.stationNumber === stub.stationNumber);
    const square = stop ? squareOf.get(stop.stationId) : undefined;
    if (square) stubSquares.set(`${stub.lineId}|${square}`, stub);
  }

  const terminusBadges: (LineBadge & { station: StationId; direction: Point })[] = [];
  const stubPaths: LineStubPath[] = [];
  const badges: LineBadge[] = [];
  for (const line of lines) {
    const appearances = new Map<StationId, number>();
    for (const squares of line.sections) {
      for (const id of squares) appearances.set(id, (appearances.get(id) ?? 0) + 1);
    }
    line.sections.forEach((squares, sectionIndex) => {
      if (squares.length < 2) return;
      const ends: [StationId, StationId, string][] = [
        [squares[0], squares[1], 'start'],
        [squares[squares.length - 1], squares[squares.length - 2], 'end'],
      ];
      for (const [end, neighbor, side] of ends) {
        // 支線の合流点や環状部の折り返し点は路線の端ではない
        if ((appearances.get(end) ?? 0) > 1) continue;
        const p = position.get(end);
        const q = position.get(neighbor);
        if (!p || !q) continue;
        const direction = unit(p.x - q.x, p.y - q.y);
        const { offset, normal } = offsetOn(end, neighbor, line.id);
        const base = { x: p.x + normal.x * offset, y: p.y + normal.y * offset };
        const stub = stubSquares.get(`${line.id}|${end}`);
        let distance = TERMINUS_DISTANCE;
        if (stub) {
          stubPaths.push({
            key: `${line.id}:${sectionIndex}:${side}`,
            lineId: line.id,
            from: base,
            to: { x: base.x + direction.x * STUB_LENGTH, y: base.y + direction.y * STUB_LENGTH },
            label: stub.label,
          });
          distance += STUB_LENGTH - 8;
        }
        terminusBadges.push({
          key: `${line.id}:${sectionIndex}:${side}`,
          lineId: line.id,
          kind: 'terminus',
          x: base.x + direction.x * distance,
          y: base.y + direction.y * distance,
          station: end,
          direction,
        });
      }

      // 長い区間の途中にも路線記号を置く(他路線と重なる接続は避ける)
      let travelled = 0;
      let next = ALONG_INTERVAL / 2;
      for (let i = 1; i < squares.length; i++) {
        const a = position.get(squares[i - 1]);
        const b = position.get(squares[i]);
        if (!a || !b) continue;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        travelled += length;
        if (travelled < next) continue;
        const edge = edgeByPair.get(pairKey(squares[i - 1], squares[i]));
        if (!edge || (linesByEdge.get(edge.id)?.length ?? 0) !== 1) continue;
        if (length < ALONG_MIN_SEGMENT) continue;
        badges.push({
          key: `${line.id}:${sectionIndex}:along${i}`,
          lineId: line.id,
          kind: 'along',
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
        next = travelled + ALONG_INTERVAL;
      }
    });
  }

  // 同じ駅で同じ向きに出る端の記号は、向きと直角に並べて重ならないようにする
  const byStation = new Map<StationId, typeof terminusBadges>();
  for (const badge of terminusBadges) {
    const list = byStation.get(badge.station) ?? [];
    list.push(badge);
    byStation.set(badge.station, list);
  }
  for (const list of byStation.values()) {
    const used = new Set<number>();
    list.forEach((badge, i) => {
      if (used.has(i)) return;
      const cluster = list.filter(
        (other, j) =>
          !used.has(j) &&
          badge.direction.x * other.direction.x + badge.direction.y * other.direction.y > 0.8,
      );
      cluster.forEach((c) => used.add(list.indexOf(c)));
      const mean = unit(
        cluster.reduce((s, c) => s + c.direction.x, 0),
        cluster.reduce((s, c) => s + c.direction.y, 0),
      );
      const across = { x: -mean.y, y: mean.x };
      const cx = cluster.reduce((s, c) => s + c.x, 0) / cluster.length;
      const cy = cluster.reduce((s, c) => s + c.y, 0) / cluster.length;
      cluster.forEach((c, k) => {
        const shift = (k - (cluster.length - 1) / 2) * BADGE_SPREAD;
        badges.push({
          key: c.key,
          lineId: c.lineId,
          kind: 'terminus',
          x: cx + across.x * shift,
          y: cy + across.y * shift,
        });
      });
    });
  }

  const linesByStation = new Map<StationId, string[]>();
  for (const line of lines) {
    for (const squares of line.sections) {
      for (const id of squares) {
        const list = linesByStation.get(id) ?? [];
        if (!list.includes(line.id)) list.push(line.id);
        linesByStation.set(id, list);
      }
    }
  }

  const membersByStation = new Map<StationId, MemberStation[]>();
  for (const site of geography?.stations ?? []) {
    const numbers: MemberStation['numbers'] = [];
    for (const section of geography!.lineSections) {
      for (const stop of section.stops) {
        if (stop.stationId === site.id && !numbers.some((n) => n.number === stop.stationNumber)) {
          numbers.push({ number: stop.stationNumber, lineId: section.lineId });
        }
      }
    }
    const list = membersByStation.get(site.gameStationId) ?? [];
    const member = { id: site.id, name: site.name, numbers };
    if (site.id === site.gameStationId) list.unshift(member);
    else list.push(member);
    membersByStation.set(site.gameStationId, list);
  }

  return {
    lines,
    segments,
    walkEdges,
    plainEdges,
    badges,
    stubs: stubPaths,
    linesByStation,
    membersByStation,
  };
}
