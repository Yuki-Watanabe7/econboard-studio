import type { GameMap, GameState, PlayerId, RuleResult, StationId } from '../types';
import { addLog, findPlayer, findStation, updatePlayer } from './helpers';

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
 * 1歩で進める駅。直前にいた駅(prev)へはすぐ引き返せない。行き止まり(ほかに進める駅がない)だけは折り返せる。
 * 到達可能駅の計算と経路の復元・検査はすべてこの関数で1歩を決め、同じ移動ルールにそろえる。
 */
function nextStations(
  adjacency: Map<StationId, StationId[]>,
  station: StationId,
  prev: StationId | null,
): StationId[] {
  const neighbors = adjacency.get(station) ?? [];
  const options = neighbors.filter((n) => n !== prev);
  return options.length > 0 ? options : neighbors; // 行き止まり: 折り返しを許可
}

/**
 * 指定歩数ちょうどで到達できる駅の一覧を返す。
 *
 * 移動ルール:
 * - 1歩ごとに接続駅へ進む
 * - 直前にいた駅へすぐ引き返すことはできない(行き止まりの場合のみ折り返し可)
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

  // (現在駅, 直前駅) の組を状態として steps 回展開する
  let frontier = new Map<string, { station: StationId; prev: StationId | null }>();
  frontier.set(`${fromStationId}|`, { station: fromStationId, prev: null });

  for (let step = 0; step < steps; step += 1) {
    const next = new Map<string, { station: StationId; prev: StationId | null }>();
    for (const { station, prev } of frontier.values()) {
      for (const neighbor of nextStations(adjacency, station, prev)) {
        next.set(`${neighbor}|${station}`, { station: neighbor, prev: station });
      }
    }
    frontier = next;
  }

  return [...new Set([...frontier.values()].map((f) => f.station))].sort();
}

/**
 * 経路の好み。prev → current → next と進む1歩の「選びにくさ」を返す(0 以上を想定)。
 * prev は出発直後の1歩では null。合法かどうかには関わらず、同じ駅へ着く経路が複数あるときの代表を選ぶのにだけ使う。
 */
export type MoveStepCost = (prev: StationId | null, current: StationId, next: StationId) => number;

export interface MovePathOptions {
  /** 経路の好み(省略時は折り返しを避けるだけ)。画面が「路線を乗り換えにくい」などの好みを渡す */
  stepCost?: MoveStepCost;
}

/** 行き止まりでの折り返しを含む経路は、ほかに経路があればなるべく選ばない */
const TURNAROUND_COST = 10;

interface PathNode {
  station: StationId;
  prev: StationId | null;
  cost: number;
  /** 1歩前の状態のキー(出発点は null) */
  parent: string | null;
}

/**
 * 指定歩数ちょうどで着ける駅ごとに、そこへ着く合法な経路を1つずつ復元する(移動ルールは getReachableStations と同じ)。
 * 返す経路は出発駅から到着駅までの駅の並び(長さは steps + 1)。キーの集合は getReachableStations の結果と一致する。
 *
 * 同じ駅へ着く経路が複数あるときは、1歩ごとの好み(折り返し + options.stepCost)の合計が最も小さいものを代表にし、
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
  const { stepCost } = options;

  // (現在駅, 直前駅) の組を状態とし、歩数ごとに「その状態へ着く最も好ましい1歩前の状態」を覚えておく
  const layers: Map<string, PathNode>[] = [
    new Map([[`${fromStationId}|`, { station: fromStationId, prev: null, cost: 0, parent: null }]]),
  ];
  for (let step = 0; step < steps; step += 1) {
    const next = new Map<string, PathNode>();
    for (const [key, node] of layers[step]) {
      for (const neighbor of nextStations(adjacency, node.station, node.prev)) {
        const cost =
          node.cost +
          (neighbor === node.prev ? TURNAROUND_COST : 0) +
          (stepCost?.(node.prev, node.station, neighbor) ?? 0);
        const nextKey = `${neighbor}|${node.station}`;
        const existing = next.get(nextKey);
        if (!existing || cost < existing.cost) {
          next.set(nextKey, { station: neighbor, prev: node.station, cost, parent: key });
        }
      }
    }
    layers.push(next);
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
 * 駅の並びが移動ルールどおりの経路か(各歩が接続駅で、直前の駅へすぐ引き返していない。行き止まりの折り返しは可)。
 * 歩数は path.length - 1。
 */
export function isLegalMovePath(map: GameMap, path: StationId[]): boolean {
  if (path.length === 0 || !map.stations.some((s) => s.id === path[0])) return false;
  const adjacency = buildAdjacency(map);
  for (let i = 1; i < path.length; i += 1) {
    const prev = i >= 2 ? path[i - 2] : null;
    if (!nextStations(adjacency, path[i - 1], prev).includes(path[i])) return false;
  }
  return true;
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
