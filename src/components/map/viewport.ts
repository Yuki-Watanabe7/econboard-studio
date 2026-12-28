import type { Point } from '../scenery/geometry';

/** 地図の表示範囲の計算(パン・ズーム)。DOM に依存しない純粋関数だけを置く */

export interface Size {
  width: number;
  height: number;
}

/** 表示状態: 画面中央に来る地図上の点と、地図1単位あたりの画面ピクセル数 */
export interface MapView {
  cx: number;
  cy: number;
  scale: number;
}

export interface ScaleLimits {
  min: number;
  max: number;
  /** 地図全体がちょうど収まる倍率 */
  fit: number;
}

/** 地図の端に残す余白(画面ピクセル)。重ねた操作部品の下に駅が隠れないようにする */
export const VIEW_PADDING = 28;
/** 駅に寄るときの既定の倍率(これより引いていたらここまで寄る) */
export const FOCUS_SCALE = 0.9;
/**
 * 駅名と駅の印を読める倍率の目安。地図全体がこれ以上の倍率で収まる小さなマップは全体を見せて始め、
 * 収まらない大きなマップでは、自動で地図を動かすときにこれより引かない。
 */
export const READABLE_SCALE = 0.75;

export function fitScale(map: Size, viewport: Size, padding = VIEW_PADDING): number {
  const width = Math.max(1, viewport.width - padding * 2);
  const height = Math.max(1, viewport.height - padding * 2);
  return Math.min(width / map.width, height / map.height);
}

export function scaleLimits(map: Size, viewport: Size): ScaleLimits {
  const fit = fitScale(map, viewport);
  return { fit, min: fit * 0.85, max: Math.max(2.4, fit * 3) };
}

export function clampScale(scale: number, limits: ScaleLimits): number {
  return Math.min(limits.max, Math.max(limits.min, scale));
}

/**
 * 地図が画面から外れすぎないよう中心を制限する。表示幅が地図より広い軸は中央に固定し、
 * 狭い軸は地図の端が余白の分だけ内側に来るところまで動かせる。
 */
export function clampView(view: MapView, map: Size, viewport: Size, limits: ScaleLimits): MapView {
  const scale = clampScale(view.scale, limits);
  const margin = VIEW_PADDING / scale;
  const halfW = viewport.width / scale / 2;
  const halfH = viewport.height / scale / 2;
  const axis = (center: number, half: number, length: number) => {
    if (half * 2 >= length + margin * 2) return length / 2;
    return Math.min(length + margin - half, Math.max(half - margin, center));
  };
  return {
    scale,
    cx: axis(view.cx, halfW, map.width),
    cy: axis(view.cy, halfH, map.height),
  };
}

/** SVG の viewBox(地図座標で見えている範囲) */
export function viewBoxOf(view: MapView, viewport: Size) {
  const width = viewport.width / view.scale;
  const height = viewport.height / view.scale;
  return { x: view.cx - width / 2, y: view.cy - height / 2, width, height };
}

export function screenToMap(view: MapView, viewport: Size, point: Point): Point {
  const box = viewBoxOf(view, viewport);
  return { x: box.x + point.x / view.scale, y: box.y + point.y / view.scale };
}

/** 画面上の point(画面左上からのピクセル)の下にある地図上の点を動かさずに拡大・縮小する */
export function zoomAround(
  view: MapView,
  viewport: Size,
  nextScale: number,
  point: Point = { x: viewport.width / 2, y: viewport.height / 2 },
): MapView {
  const anchor = screenToMap(view, viewport, point);
  const box = { width: viewport.width / nextScale, height: viewport.height / nextScale };
  return {
    scale: nextScale,
    cx: anchor.x - point.x / nextScale + box.width / 2,
    cy: anchor.y - point.y / nextScale + box.height / 2,
  };
}

/** 画面上で dx, dy ピクセル動かす(指やマウスの動きと地図が同じ向きに動く) */
export function panBy(view: MapView, dx: number, dy: number): MapView {
  return { ...view, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale };
}

/** 地図上の点が、画面の内側 inset ピクセルより内に見えているか */
export function isVisible(view: MapView, viewport: Size, point: Point, inset = 0): boolean {
  const box = viewBoxOf(view, viewport);
  const margin = inset / view.scale;
  return (
    point.x >= box.x + margin &&
    point.x <= box.x + box.width - margin &&
    point.y >= box.y + margin &&
    point.y <= box.y + box.height - margin
  );
}

/** 点の集まりがすべて収まる表示(1点なら maxScale までで寄る) */
export function viewForPoints(
  points: Point[],
  viewport: Size,
  limits: ScaleLimits,
  maxScale = FOCUS_SCALE * 1.3,
  padding = 90,
): MapView | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min(
    (viewport.width - padding * 2) / Math.max(1, maxX - minX),
    (viewport.height - padding * 2) / Math.max(1, maxY - minY),
    Math.max(maxScale, limits.min),
  );
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    scale: clampScale(scale, limits),
  };
}

export interface NearbyView {
  view: MapView;
  /** 枠に収めた点(起点と、起点に近い順に入れた候補) */
  shown: Point[];
}

/**
 * 起点(現在地・目的地)とその近くの候補を、駅名が読める倍率のまま見せる表示。
 * 候補を起点に近い順に足し、倍率が minScale を下回る候補の手前で止める(遠い候補のために引かない)。
 * 入りきらない候補が残るときは、入れた点を収めたまま読める範囲でいちばん広く(minScale で)見せ、
 * 周りの様子と、その先へ地図を動かす手がかりを残す。収まる候補がなければ起点を中央に minScale で見せる。
 * 地図全体が minScale 以上で収まる小さなマップでは、倍率の下限(limits.min)まで引いてよい。
 */
export function viewNear(
  anchor: Point,
  candidates: Point[],
  viewport: Size,
  limits: ScaleLimits,
  minScale = READABLE_SCALE,
): NearbyView {
  const floor = limits.fit >= minScale ? limits.min : minScale;
  const distance = (p: Point) => Math.hypot(p.x - anchor.x, p.y - anchor.y);
  const byDistance = [...candidates].sort((a, b) => distance(a) - distance(b));
  const shown = [anchor];
  let view: MapView = { cx: anchor.x, cy: anchor.y, scale: clampScale(minScale, limits) };
  for (const candidate of byDistance) {
    const next = viewForPoints([...shown, candidate], viewport, limits);
    if (!next || next.scale < floor - 1e-9) break;
    shown.push(candidate);
    view = next;
  }
  if (shown.length <= candidates.length) {
    view = { ...view, scale: clampScale(floor, limits) };
  }
  return { view, shown };
}

/**
 * 駅マーク・駅名を引いた表示でも読める大きさにする倍率。原寸付近では 1、
 * 縮小するほど大きくし、上限で止める(拡大時に地図ごと大きくなる分はそのまま)。
 */
export function markerScale(scale: number): number {
  return Math.min(1.7, Math.max(1, (0.9 / scale) ** 0.6));
}

/**
 * 盤面の駒の倍率。駒は盤面で最も大事な印なので、駅マーク(markerScale)よりさらに少し大きくし、
 * 地図全体を見渡す倍率でも誰がどこにいるかを見分けられるようにする。
 */
export function pieceScale(scale: number): number {
  return markerScale(scale) * Math.min(1.45, Math.max(1, (0.6 / scale) ** 0.4));
}

/** ラベル配置などの再計算を間引くため、倍率を 1/4 段(2^(1/4))刻みに丸める */
export function scaleBucket(scale: number): number {
  return 2 ** (Math.round(Math.log2(scale) * 4) / 4);
}

/** 駅名の文字サイズ(地図座標)。引いた表示でも画面上で minPx を下回らないようにする */
export function labelFontSize(scale: number, minPx = 10.5): number {
  return Math.max(13 * markerScale(scale), minPx / scale);
}

/**
 * 点が画面の内側 inset ピクセルより内に入るよう、表示を最小限だけ動かした表示(倍率は変えない)。
 * すでに内側にあれば同じ表示を返す。移動中の駒をカメラが追うときに使う(駒が端に近づいたときだけ動かす)。
 */
export function followView(view: MapView, viewport: Size, point: Point, inset: number): MapView {
  const box = viewBoxOf(view, viewport);
  const mx = Math.min(inset / view.scale, box.width / 2);
  const my = Math.min(inset / view.scale, box.height / 2);
  const shift = (value: number, low: number, high: number) =>
    value < low ? value - low : value > high ? value - high : 0;
  const dx = shift(point.x, box.x + mx, box.x + box.width - mx);
  const dy = shift(point.y, box.y + my, box.y + box.height - my);
  return dx === 0 && dy === 0 ? view : { ...view, cx: view.cx + dx, cy: view.cy + dy };
}

/** 表示を target へ割合 t(0〜1)だけ近づける(カメラの追従を滑らかにする) */
export function easeViewToward(view: MapView, target: MapView, t: number): MapView {
  const k = Math.min(1, Math.max(0, t));
  return {
    cx: view.cx + (target.cx - view.cx) * k,
    cy: view.cy + (target.cy - view.cy) * k,
    scale: view.scale * (target.scale / view.scale) ** k,
  };
}
