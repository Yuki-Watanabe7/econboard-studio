import { getGameScenario } from '../scenarios';
import { distancesToDestination } from './movement';
import type {
  GameScenario,
  Player,
  GameState,
  PlayerId,
  RuleResult,
  Station,
  StationId,
} from '../types';
import { addLog, findPlayer, findStation, updatePlayer, PAYMENT_REQUIRED } from './helpers';
import { recalculateAllNetWorth } from './settlement';

/**
 * 目的地システム。
 *
 * 全プレイヤー共通の目的地駅を1つ持ち、到着したプレイヤーに報酬を支払って
 * 次の目的地を抽選する。movePlayer(移動そのもの)・駅種別効果(stationEffects)
 * とは分離し、乱数は注入して純粋関数性とテスト容易性を保つ。
 *
 * 同一駅で目的地到着と駅種別効果が重なる場合の解決順は game.ts の moveTo が定める:
 * 移動ログ → 目的地到着報酬 → 駅種別効果(経済イベント)。
 */

/** 除外駅を除いた全駅から一様に1駅選ぶ。候補がなければ null。 */
export function selectDestinationStation(
  stations: Station[],
  random: () => number,
  excludeStationIds: StationId[] = [],
): StationId | null {
  const candidates = stations.filter((s) => !excludeStationIds.includes(s.id));
  if (candidates.length === 0) {
    return null;
  }
  const index = Math.min(Math.floor(random() * candidates.length), candidates.length - 1);
  return candidates[index].id;
}

/**
 * 抽選時に最も近い現役の駒からの最短歩数で、全員に共通の報酬を決める。
 * 誰かが既にいる駅なら0歩。以後は迂回・振り直し・手番の経過でも増額しない。
 */
export function determineDestinationReward(
  scenario: Pick<GameScenario, 'map' | 'destinationReward'>,
  players: Player[],
  destinationId: StationId,
): number {
  const distances = distancesToDestination(scenario.map, destinationId);
  const { base, perStep, maxSteps } = scenario.destinationReward;
  const steps = players
    .filter((player) => !player.status.bankrupt)
    .map((player) => distances.get(player.currentStationId))
    .filter((distance): distance is number => distance !== undefined);
  return base + perStep * (steps.length ? Math.min(maxSteps, ...steps) : 0);
}

export function calculateDestinationReward(state: GameState, playerId: PlayerId): number {
  return findPlayer(state, playerId) ? state.currentDestinationReward : 0;
}

/**
 * プレイヤーの現在駅が目的地なら、報酬支払い → 次の目的地の抽選を行う。
 * 目的地以外の駅、またはゲーム終了後は何もしない。
 * 報酬支払い後は総資産を再計算する。
 */
export function resolveDestinationArrival(
  state: GameState,
  playerId: PlayerId,
  random: () => number,
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  if (state.gameOver) {
    return { ok: true, state };
  }
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  if (player.status.bankrupt || player.currentStationId !== state.currentDestinationStationId) {
    return { ok: true, state };
  }
  const station = findStation(state, state.currentDestinationStationId);
  if (!station) {
    return { ok: false, reason: `目的地駅 ${state.currentDestinationStationId} が存在しない` };
  }

  const reward = calculateDestinationReward(state, playerId);
  let next = updatePlayer(state, playerId, (p) => ({ ...p, cash: p.cash + reward }));
  next = addLog(
    next,
    'destination',
    `${player.name} が目的地 ${station.name} に到着! 報酬 ${reward.toLocaleString()}G を獲得した`,
    playerId,
    { kind: 'destinationReached', playerId, stationId: station.id, reward },
  );

  // 直前の目的地と同じ駅は連続で選ばない
  const nextDestinationId = selectDestinationStation(next.map.stations, random, [station.id]);
  if (nextDestinationId !== null) {
    const nextStation = findStation(next, nextDestinationId);
    const nextReward = determineDestinationReward(
      getGameScenario(next),
      next.players,
      nextDestinationId,
    );
    next = {
      ...next,
      currentDestinationStationId: nextDestinationId,
      currentDestinationReward: nextReward,
    };
    next = addLog(
      next,
      'destination',
      `次の目的地は ${nextStation?.name} に決まった。先着報酬 ${nextReward.toLocaleString()}G`,
      undefined,
      {
        kind: 'destinationChanged',
        fromStationId: station.id,
        toStationId: nextDestinationId,
        reward: nextReward,
      },
    );
  }

  return { ok: true, state: recalculateAllNetWorth(next) };
}
