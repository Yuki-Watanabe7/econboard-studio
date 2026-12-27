import type { GameMap } from '../../game/types';

/** 盤面 SVG の論理座標 */
export interface Point {
  x: number;
  y: number;
}

/**
 * 背景イラストの位置指定。マップの表示座標は実際の緯度経度と一致しない(郊外の圧縮・個別調整がある)ため、
 * 川や公園は駅の表示座標を基準に置く。駅 ID が見つからない指定は描画時に無視される。
 * - station: 駅の位置(+ずらし量)
 * - between: 2駅を結ぶ線分上の点(t=0.5 で中点)。「この2駅の間を川が通る」を表す
 * - centroid: 複数駅の重心
 * - x / y: 盤面座標の固定点(盤面の外側に伸ばす端点など)
 */
export type Anchor =
  | { station: string; dx?: number; dy?: number }
  | { between: [string, string]; t?: number; dx?: number; dy?: number }
  | { centroid: string[]; dx?: number; dy?: number }
  | { x: number; y: number };

/** 盤面全体の大きさ。右端・下端の駅名が切れないよう余白を足す */
export function mapBounds(map: GameMap): { width: number; height: number } {
  return {
    width: Math.max(...map.stations.map((s) => s.position.x)) + 85,
    height: Math.max(...map.stations.map((s) => s.position.y)) + 65,
  };
}

/** 指定が参照する駅 ID の一覧(データ整合性テスト用) */
export function anchorStationIds(anchor: Anchor): string[] {
  if ('station' in anchor) return [anchor.station];
  if ('between' in anchor) return [...anchor.between];
  if ('centroid' in anchor) return [...anchor.centroid];
  return [];
}

export function resolveAnchor(map: GameMap, anchor: Anchor): Point | null {
  if ('x' in anchor) return { x: anchor.x, y: anchor.y };
  const positions = anchorStationIds(anchor).map(
    (id) => map.stations.find((s) => s.id === id)?.position,
  );
  if (positions.length === 0 || positions.some((p) => p === undefined)) return null;
  const points = positions as Point[];
  const dx = anchor.dx ?? 0;
  const dy = anchor.dy ?? 0;
  if ('between' in anchor) {
    const t = anchor.t ?? 0.5;
    const [a, b] = points;
    return { x: a.x + (b.x - a.x) * t + dx, y: a.y + (b.y - a.y) * t + dy };
  }
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length + dx, y: sum.y / points.length + dy };
}

/** 解決できた点だけを順に返す */
export function resolveAnchors(map: GameMap, anchors: readonly Anchor[]): Point[] {
  return anchors.flatMap((a) => {
    const point = resolveAnchor(map, a);
    return point ? [point] : [];
  });
}

const round = (n: number) => Math.round(n * 10) / 10;

/** 点列を通る滑らかな曲線(Catmull-Rom を3次ベジェに変換)の SVG path */
export function smoothPath(points: readonly Point[], closed = false): string {
  if (points.length < 2) return '';
  const at = (i: number) =>
    closed
      ? points[(i + points.length) % points.length]
      : points[Math.max(0, Math.min(points.length - 1, i))];
  const segments = closed ? points.length : points.length - 1;
  let d = `M${round(points[0].x)} ${round(points[0].y)}`;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`;
  }
  return closed ? d + ' Z' : d;
}

/** 文字列から決まる疑似乱数(表示専用。ゲームの乱数とは無関係で、同じ入力なら同じ絵になる) */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 楕円をゆらがせた有機的な閉曲線(公園・丘などの輪郭) */
export function blobPath(
  center: Point,
  rx: number,
  ry: number,
  seed: string,
  wobble = 0.12,
): string {
  const random = seededRandom(seed);
  const count = 10;
  const phase = random() * Math.PI * 2;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = phase + (i / count) * Math.PI * 2;
    const scale = 1 + (random() * 2 - 1) * wobble;
    return {
      x: center.x + Math.cos(angle) * rx * scale,
      y: center.y + Math.sin(angle) * ry * scale,
    };
  });
  return smoothPath(points, true);
}

/** 地域ごとの駅の重心(地域名の透かし文字の位置) */
export function regionCentroids(map: GameMap): { id: string; name: string; point: Point }[] {
  return map.regions.flatMap((region) => {
    const stations = map.stations.filter((s) => s.regionId === region.id);
    if (stations.length === 0) return [];
    const point = resolveAnchor(map, { centroid: stations.map((s) => s.id) });
    return point ? [{ id: region.id, name: region.name, point }] : [];
  });
}
