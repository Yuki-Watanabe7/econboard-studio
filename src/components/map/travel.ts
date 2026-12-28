import type { MoveStepCost } from '../../game/rules/movement';
import type { GameMap, StationId } from '../../game/types';
import type { RouteModel } from './routeModel';

/**
 * 移動の経路を地図の路線として読むための計算。DOM に依存しない純粋関数。
 * 経路そのもの(どの駅を通るか)は rules/movement.ts の findMovePaths が移動ルールどおりに復元し、
 * ここでは「同じ駅へ着く経路が複数あるとき、列車に乗っているように見える経路を代表にする好み」と、
 * 経路を路線ごとの区間にまとめた表示用の情報だけを作る(どちらもゲームの結果には影響しない)。
 */

function pairKey(a: StationId, b: StationId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 接続(2駅の組)ごとの、通る路線と徒歩乗換かどうか */
export interface EdgeLineIndex {
  /** その接続を通る路線 ID(路線の並び順)。路線のない接続は空 */
  linesOf: (a: StationId, b: StationId) => string[];
  /** 路線ではなく徒歩の乗換で結ばれた接続か */
  isWalk: (a: StationId, b: StationId) => boolean;
}

export function buildEdgeLineIndex(map: GameMap, model: RouteModel): EdgeLineIndex {
  const pairOfEdge = new Map(map.edges.map((e) => [e.id, pairKey(e.fromStationId, e.toStationId)]));
  const lines = new Map<string, string[]>();
  for (const segment of model.segments) {
    const pair = pairOfEdge.get(segment.edgeId);
    if (!pair) continue;
    const list = lines.get(pair) ?? [];
    if (!list.includes(segment.lineId)) list.push(segment.lineId);
    lines.set(pair, list);
  }
  const walks = new Set(model.walkEdges.map((e) => pairKey(e.fromStationId, e.toStationId)));
  return {
    linesOf: (a, b) => lines.get(pairKey(a, b)) ?? [],
    isWalk: (a, b) => walks.has(pairKey(a, b)),
  };
}

/** 路線を乗り換える(徒歩乗換を含む)1歩の選びにくさ */
export const LINE_CHANGE_COST = 1;
/** 折れ曲がる1歩の選びにくさの上限(真後ろへ向きを変えるとき)。まっすぐ進むと 0 */
export const TURN_COST = 0.3;

/**
 * 経路の好み(findMovePaths の stepCost)。同じ駅へ着く経路が複数あるとき、
 * 路線を乗り換えず、なるべくまっすぐ進む経路を代表にする。路線のないマップでは曲がり方だけで選ぶ。
 */
export function travelStepCost(map: GameMap, model: RouteModel): MoveStepCost {
  const index = buildEdgeLineIndex(map, model);
  const position = new Map(map.stations.map((s) => [s.id, s.position]));
  return (prev, current, next) => {
    if (prev === null) return 0;
    let cost = 0;
    const before = index.linesOf(prev, current);
    const after = index.linesOf(current, next);
    const routed =
      before.length > 0 ||
      after.length > 0 ||
      index.isWalk(prev, current) ||
      index.isWalk(current, next);
    if (routed && !before.some((line) => after.includes(line))) cost += LINE_CHANGE_COST;
    const p = position.get(prev);
    const c = position.get(current);
    const n = position.get(next);
    if (p && c && n) {
      const a = { x: c.x - p.x, y: c.y - p.y };
      const b = { x: n.x - c.x, y: n.y - c.y };
      const length = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
      if (length > 0) {
        const cos = (a.x * b.x + a.y * b.y) / length;
        cost += (TURN_COST * (1 - cos)) / 2;
      }
    }
    return cost;
  };
}

/**
 * 経路の1区間。line: 同じ路線で続けて進む / walk: 徒歩乗換 / plain: 路線の情報がない接続。
 * stationIds は区間の始まりと終わりの駅を含む(隣の区間と端の駅を共有する)。
 */
export interface TravelLeg {
  kind: 'line' | 'walk' | 'plain';
  /** kind が line のときの路線(その区間のすべての接続を通る路線のうち、並び順で先のもの) */
  lineId: string | null;
  stationIds: StationId[];
}

/**
 * 経路を「同じ路線で進む区間」ごとにまとめる。統合した駅マスの中の乗換は歩数に数えないため区間を分けず、
 * 別マスへの徒歩乗換は1歩の徒歩区間として示す。
 */
export function buildTravelLegs(path: StationId[], index: EdgeLineIndex): TravelLeg[] {
  const legs: (TravelLeg & { lines: string[] })[] = [];
  for (let i = 1; i < path.length; i += 1) {
    const [a, b] = [path[i - 1], path[i]];
    const lines = index.linesOf(a, b);
    const kind: TravelLeg['kind'] =
      lines.length > 0 ? 'line' : index.isWalk(a, b) ? 'walk' : 'plain';
    const current = legs[legs.length - 1];
    if (current && current.kind === kind) {
      const shared = current.lines.filter((line) => lines.includes(line));
      if (kind !== 'line' || shared.length > 0) {
        current.lines = shared;
        current.stationIds.push(b);
        continue;
      }
    }
    legs.push({ kind, lineId: null, lines, stationIds: [a, b] });
  }
  return legs.map(({ kind, lines, stationIds }) => ({
    kind,
    lineId: kind === 'line' ? lines[0] : null,
    stationIds,
  }));
}
