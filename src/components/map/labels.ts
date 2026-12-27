/** 駅名ラベルの配置(重なりを避ける)。DOM に依存しない純粋関数 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LabelRequest {
  id: string;
  text: string;
  x: number;
  y: number;
  /** 駅マークの半径(ラベルはこの外側に置く) */
  radius: number;
  /** 小さいほど先に場所を取る */
  priority: number;
  /** 重なっても必ず表示する(選択中・現在地・目的地・移動候補など) */
  force?: boolean;
}

export type LabelAnchor = 'middle' | 'start' | 'end';

export interface PlacedLabel {
  id: string;
  x: number;
  y: number;
  anchor: LabelAnchor;
  box: Box;
}

/** 全角は1文字 = 文字サイズ、半角は約0.6文字分として幅を見積もる */
export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) width += ch.charCodeAt(0) > 0xff ? fontSize : fontSize * 0.6;
  return width;
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function candidates(request: LabelRequest, fontSize: number) {
  const { x, y, radius } = request;
  const halo = 3;
  const width = estimateTextWidth(request.text, fontSize) + halo * 2;
  const height = fontSize * 1.2;
  const gap = 3;
  return [
    {
      x,
      y: y + radius + gap + fontSize * 0.95,
      anchor: 'middle' as const,
      box: { x: x - width / 2, y: y + radius + gap - 1, width, height },
    },
    {
      x: x + radius + gap + halo,
      y: y + fontSize * 0.36,
      anchor: 'start' as const,
      box: { x: x + radius + gap, y: y - height / 2, width, height },
    },
    {
      x: x - radius - gap - halo,
      y: y + fontSize * 0.36,
      anchor: 'end' as const,
      box: { x: x - radius - gap - width, y: y - height / 2, width, height },
    },
    {
      x,
      y: y - radius - gap - fontSize * 0.3,
      anchor: 'middle' as const,
      box: { x: x - width / 2, y: y - radius - gap - height, width, height },
    },
  ];
}

/**
 * 優先度の高い駅から順に、下 → 右 → 左 → 上の順で空いている位置へ駅名を置く。
 * 空きがなければ表示しない(force の駅は最も重なりの少ない位置に必ず置く)。
 * obstacles には駅マークや路線記号など、ラベルで隠したくない箱を渡す。
 * 自分の駅マークの箱は id が一致すれば障害物から除く。
 */
export function placeLabels(
  requests: LabelRequest[],
  fontSize: number,
  obstacles: (Box & { id?: string })[] = [],
): Map<string, PlacedLabel> {
  const placed = new Map<string, PlacedLabel>();
  const taken: Box[] = [];
  const sorted = [...requests].sort((a, b) => a.priority - b.priority);
  for (const request of sorted) {
    const options = candidates(request, fontSize);
    const blockers = obstacles.filter((o) => o.id !== request.id);
    const cost = (box: Box) =>
      taken.filter((t) => boxesOverlap(t, box)).length * 3 +
      blockers.filter((o) => boxesOverlap(o, box)).length;
    let best = options.find((o) => cost(o.box) === 0);
    if (!best && request.force) {
      best = options.reduce((a, b) => (cost(b.box) < cost(a.box) ? b : a));
    }
    if (!best) continue;
    placed.set(request.id, { id: request.id, ...best });
    taken.push(best.box);
  }
  return placed;
}
