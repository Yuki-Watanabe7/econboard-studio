import type { GameMap, GameState, PlayerId, RuleResult, StationId } from '../types';
import { addLog, findPlayer, findStation, updatePlayer, PAYMENT_REQUIRED } from './helpers';

/**
 * サイコロを振る。乱数生成器を注入することでテスト可能にする。
 * boardgame.io 統合側では ctx.random を渡す。
 */
export function rollDice(random: () => number, sides = 6): number {
  const value = Math.floor(random() * sides) + 1;
  return Math.min(Math.max(value, 1), sides);
}

/** 複数サイコロを振った結果。個々の出目と合計を両方保持する(ログ表示・合計移動の両方に使う) */
export interface DiceRollOutcome {
  rolls: number[];
  total: number;
}

/** サイコロを diceCount 個振る(double-dice / triple-dice / reroll-dice の共通処理) */
export function rollMultipleDice(
  random: () => number,
  diceCount: number,
  sides = 6,
): DiceRollOutcome {
  const rolls = Array.from({ length: diceCount }, () => rollDice(random, sides));
  return { rolls, total: rolls.reduce((sum, r) => sum + r, 0) };
}

/** 実際の出目と移動歩数が異なるのは、今回の出目に切符を使ったときだけ。 */
export function isMoveAdjusted(state: Pick<GameState, 'lastDiceRoll' | 'lastDiceRolls'>): boolean {
  return (
    state.lastDiceRoll !== null &&
    state.lastDiceRoll !== state.lastDiceRolls.reduce((sum, n) => sum + n, 0)
  );
}

function formatDiceRollMessage(playerName: string, rolls: number[], isReroll: boolean): string {
  if (rolls.length === 1) {
    return isReroll
      ? `${playerName} はサイコロを振り直し、${rolls[0]} を出した`
      : `${playerName} はサイコロで ${rolls[0]} を出した`;
  }
  const total = rolls.reduce((sum, r) => sum + r, 0);
  const label = isReroll ? `${rolls.length}個サイコロ(振り直し)` : `${rolls.length}個サイコロ`;
  return `${playerName} は${label}: ${rolls.join(' + ')} = ${total}`;
}

/**
 * 駅間の接続を1歩として目的地から幅優先で数える。最短経路は同じ駅を2度通らないため、
 * 即時の引き返しや行き止まりの折り返しは不要。出目ちょうどの候補は getReachableStations で別に求める。
 */
export function distancesToDestination(
  map: GameMap,
  destination: StationId,
): Map<StationId, number> {
  const adjacency = buildAdjacency(map);
  const distances = new Map<StationId, number>();
  if (!adjacency.has(destination)) return distances;

  distances.set(destination, 0);
  const queue = [destination];
  for (let i = 0; i < queue.length; i++) {
    const station = queue[i];
    const steps = distances.get(station)!;
    for (const neighbor of adjacency.get(station) ?? []) {
      if (distances.has(neighbor)) continue;
      distances.set(neighbor, steps + 1);
      queue.push(neighbor);
    }
  }
  return distances;
}

function buildAdjacency(map: GameMap): Map<StationId, StationId[]> {
  const adjacency = new Map<StationId, StationId[]>();
  for (const station of map.stations) {
    adjacency.set(station.id, []);
  }
  for (const edge of map.edges) {
    adjacency.get(edge.fromStationId)?.push(edge.toStationId);
    adjacency.get(edge.toStationId)?.push(edge.fromStationId);
  }
  return adjacency;
}

/**
 * 1歩で進める駅。直前にいた駅(prev)へはすぐ引き返せない。行き止まり(ほかに進める駅がない)ではそこで行き詰まり、
 * 出目が余る枝はその出目では選べない。turnaround が true のときだけ、行き止まりで折り返せる(出目ちょうどに進める
 * 経路が1つもない移動の救済。allowsTurnaround を参照)。prev が null(手番の初めの1歩)なら、どの接続駅へも進める。
 * 到達可能駅の計算と経路の復元・検査はすべてこの関数で1歩を決め、同じ移動ルールにそろえる。
 */
function nextStations(
  adjacency: Map<StationId, StationId[]>,
  station: StationId,
  prev: StationId | null,
  turnaround: boolean,
): StationId[] {
  const neighbors = adjacency.get(station) ?? [];
  const options = neighbors.filter((n) => n !== prev);
  return options.length > 0 || !turnaround ? options : neighbors;
}

interface WalkState {
  station: StationId;
  prev: StationId | null;
}

/** (現在駅, 直前駅) の組を状態として steps 回展開し、steps 歩目に取りうる状態を返す */
function walkFrontier(
  adjacency: Map<StationId, StationId[]>,
  fromStationId: StationId,
  steps: number,
  turnaround: boolean,
): WalkState[] {
  let frontier = new Map<string, WalkState>([
    [`${fromStationId}|`, { station: fromStationId, prev: null }],
  ]);
  for (let step = 0; step < steps; step += 1) {
    const next = new Map<string, WalkState>();
    for (const { station, prev } of frontier.values()) {
      for (const neighbor of nextStations(adjacency, station, prev, turnaround)) {
        next.set(`${neighbor}|${station}`, { station: neighbor, prev: station });
      }
    }
    frontier = next;
    if (frontier.size === 0) break; // どの経路も行き詰まった
  }
  return [...frontier.values()];
}

/** 折り返しなしでは出目ちょうどに進める経路が1つもないか(その移動に限り、行き止まりでの折り返しを認める) */
function needsTurnaround(
  adjacency: Map<StationId, StationId[]>,
  fromStationId: StationId,
  steps: number,
): boolean {
  return walkFrontier(adjacency, fromStationId, steps, false).length === 0;
}

/**
 * この移動で行き止まりでの折り返しを認めるか。通常は認めない。どの経路でも折り返さずには出目ちょうどに
 * 進めないときだけ、その移動に限り認める(行き止まりの多いマップで移動先の候補が0件にならないための救済)。
 */
export function allowsTurnaround(map: GameMap, fromStationId: StationId, steps: number): boolean {
  return steps > 0 && needsTurnaround(buildAdjacency(map), fromStationId, steps);
}

/**
 * 指定歩数ちょうどで到達できる駅の一覧を返す。
 *
 * 移動ルール:
 * - 1歩ごとに接続駅へ進む
 * - 直前にいた駅へすぐ引き返すことはできない。行き止まりでも折り返せないので、行き止まりより先まで出目が余る
 *   枝はその出目では選べない(ちょうど行き止まりで止まる出目なら止まれる)。周回路を回って出発駅に戻るのは可
 * - 手番の初めの1歩は、前の手番に来た方向へも進める
 * - どの経路でも出目ちょうどに進めないときだけ、その移動に限り行き止まりで折り返せる(allowsTurnaround)
 */
export function getReachableStations(
  map: GameMap,
  fromStationId: StationId,
  steps: number,
): StationId[] {
  if (steps <= 0) {
    return [fromStationId];
  }
  const adjacency = buildAdjacency(map);
  let frontier = walkFrontier(adjacency, fromStationId, steps, false);
  if (frontier.length === 0) frontier = walkFrontier(adjacency, fromStationId, steps, true);
  return [...new Set(frontier.map((f) => f.station))].sort();
}

/**
 * 経路の好み。prev → current → next と進む1歩の「選びにくさ」を返す(0 以上を想定)。
 * prev は出発直後の1歩では null。合法かどうかには関わらず、同じ駅へ着く経路が複数あるときの代表を選ぶのにだけ使う。
 */
export type MoveStepCost = (prev: StationId | null, current: StationId, next: StationId) => number;

export interface MovePathOptions {
  /** 経路の好み(省略時は好みなし)。画面が「路線を乗り換えにくい」などの好みを渡す */
  stepCost?: MoveStepCost;
}

interface PathNode {
  station: StationId;
  prev: StationId | null;
  cost: number;
  /** 1歩前の状態のキー(出発点は null) */
  parent: string | null;
}

/**
 * (現在駅, 直前駅) の組を状態とし、歩数ごとに「その状態へ着く最も好ましい1歩前の状態」を覚えた層を作る。
 * layers[i] は i 歩目に取りうる状態(layers[0] は出発点だけ)。
 */
function buildPathLayers(
  adjacency: Map<StationId, StationId[]>,
  fromStationId: StationId,
  steps: number,
  turnaround: boolean,
  stepCost: MoveStepCost | undefined,
): Map<string, PathNode>[] {
  const layers: Map<string, PathNode>[] = [
    new Map([[`${fromStationId}|`, { station: fromStationId, prev: null, cost: 0, parent: null }]]),
  ];
  for (let step = 0; step < steps; step += 1) {
    const next = new Map<string, PathNode>();
    for (const [key, node] of layers[step]) {
      for (const neighbor of nextStations(adjacency, node.station, node.prev, turnaround)) {
        const cost = node.cost + (stepCost?.(node.prev, node.station, neighbor) ?? 0);
        const nextKey = `${neighbor}|${node.station}`;
        const existing = next.get(nextKey);
        if (!existing || cost < existing.cost) {
          next.set(nextKey, { station: neighbor, prev: node.station, cost, parent: key });
        }
      }
    }
    layers.push(next);
  }
  return layers;
}

/**
 * 指定歩数ちょうどで着ける駅ごとに、そこへ着く合法な経路を1つずつ復元する(移動ルールは getReachableStations と同じ)。
 * 返す経路は出発駅から到着駅までの駅の並び(長さは steps + 1)。キーの集合は getReachableStations の結果と一致する。
 *
 * 同じ駅へ着く経路が複数あるときは、1歩ごとの好み(options.stepCost)の合計が最も小さいものを代表にし、
 * 同点なら探索順(駅・接続のデータの並び)で先に見つかったものにする。乱数は使わず、同じ入力なら必ず同じ経路になる。
 * これは表示(経路の下見・移動の演出)のための復元で、どの経路を通ったかでゲームの結果は変わらない。
 */
export function findMovePaths(
  map: GameMap,
  fromStationId: StationId,
  steps: number,
  options: MovePathOptions = {},
): Map<StationId, StationId[]> {
  if (steps <= 0) {
    return new Map([[fromStationId, [fromStationId]]]);
  }
  const adjacency = buildAdjacency(map);
  let layers = buildPathLayers(adjacency, fromStationId, steps, false, options.stepCost);
  if (layers[steps].size === 0) {
    layers = buildPathLayers(adjacency, fromStationId, steps, true, options.stepCost);
  }

  // 到着駅ごとに最も好ましい最終状態を選ぶ(同点は先に見つかった方)
  const best = new Map<StationId, PathNode>();
  for (const node of layers[steps].values()) {
    const current = best.get(node.station);
    if (!current || node.cost < current.cost) best.set(node.station, node);
  }

  const paths = new Map<StationId, StationId[]>();
  for (const station of [...best.keys()].sort()) {
    let node = best.get(station)!;
    const path = [node.station];
    for (let layer = steps - 1; layer >= 0; layer -= 1) {
      node = layers[layer].get(node.parent!)!;
      path.push(node.station);
    }
    paths.set(station, path.reverse());
  }
  return paths;
}

/**
 * 出発駅から到着駅まで、指定歩数ちょうどの合法な経路を1つ返す(findMovePaths の代表経路と同じ)。
 * その歩数では着けない駅なら null。
 */
export function findMovePath(
  map: GameMap,
  fromStationId: StationId,
  toStationId: StationId,
  steps: number,
  options: MovePathOptions = {},
): StationId[] | null {
  return findMovePaths(map, fromStationId, steps, options).get(toStationId) ?? null;
}

/**
 * 駅の並びが移動ルールどおりの経路か(各歩が接続駅で、直前の駅へすぐ引き返していない)。歩数は path.length - 1。
 * 行き止まりでの折り返しは、その出発駅・歩数で折り返しを認める移動(allowsTurnaround)のときだけ合法。
 */
export function isLegalMovePath(map: GameMap, path: StationId[]): boolean {
  if (path.length === 0 || !map.stations.some((s) => s.id === path[0])) return false;
  const adjacency = buildAdjacency(map);
  const follows = (turnaround: boolean) =>
    path.every(
      (station, i) =>
        i === 0 ||
        nextStations(adjacency, path[i - 1], i >= 2 ? path[i - 2] : null, turnaround).includes(
          station,
        ),
    );
  // 折り返さない経路があるならその移動では折り返しを認めないので、折り返さない経路はいつも合法
  if (follows(false)) return true;
  return needsTurnaround(adjacency, path[0], path.length - 1) && follows(true);
}

/**
 * サイコロを diceCount 個振り、合計歩数から到達可能駅を計算して手番状態に反映する。
 * 通常のサイコロ(rollAndMove)・複数サイコロ系アイテム(double-dice/triple-dice)・
 * 振り直し系アイテム(reroll-dice)の共通処理。使用可能タイミングの検証は呼び出し側の責務。
 */
export function applyDiceRoll(
  state: GameState,
  playerId: PlayerId,
  diceCount: number,
  random: () => number,
  options: { isReroll?: boolean } = {},
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  const { rolls, total } = rollMultipleDice(random, diceCount);
  const reachable = getReachableStations(state.map, player.currentStationId, total);
  let next: GameState = {
    ...state,
    lastDiceRoll: total,
    lastDiceRolls: rolls,
    diceRollCount: state.diceRollCount + 1,
    reachableStationIds: reachable,
    turnStage: 'awaitingDestination',
  };
  next = addLog(
    next,
    'move',
    formatDiceRollMessage(player.name, rolls, options.isReroll ?? false),
    player.id,
  );
  return { ok: true, state: next };
}

/** プレイヤーを指定駅へ移動させる(到達可能かどうかの検証は呼び出し側の責務) */
export function movePlayer(
  state: GameState,
  playerId: PlayerId,
  toStationId: StationId,
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  if (player.status.bankrupt) {
    return { ok: false, reason: `${player.name} は破産しているため移動できない` };
  }
  const station = findStation(state, toStationId);
  if (!station) {
    return { ok: false, reason: `駅 ${toStationId} が存在しない` };
  }

  let next = updatePlayer(state, playerId, (p) => ({ ...p, currentStationId: toStationId }));
  next = addLog(next, 'move', `${player.name} が ${station.name} に到着した`, playerId);
  return { ok: true, state: next };
}
