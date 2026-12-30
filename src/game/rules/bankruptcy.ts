import type { GameState, Player, PlayerId, RuleResult } from '../types';
import { addLog, findPlayer, updatePlayer, PAYMENT_REQUIRED } from './helpers';
import { endPlayerTurn, finalizeGame, recalculateAllNetWorth } from './settlement';
import { appraiseProperty, salePrice } from './holdings';
import { logSynergyChanges } from './synergy';

/** 破産していないプレイヤーの一覧 */
export function solventPlayers(state: GameState): Player[] {
  return state.players.filter((p) => !p.status.bankrupt);
}

/**
 * 破産処理。プレイヤーを脱落状態にする。
 * - `status.bankrupt` を true にし、未入金収益を失う
 * - 保有物件をすべて未所有(`ownerPlayerId: null`)に戻す
 * - 破産していないプレイヤーが1人以下になったら、その時点でゲームを終了する
 *
 * 将来の支払い系イベントからも再利用できる独立した純粋関数(issue #5)。
 */
export function declareBankruptcy(state: GameState, playerId: PlayerId): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  if (state.gameOver) return { ok: false, reason: 'ゲームは終了しました' };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  if (player.status.bankrupt) {
    return { ok: false, reason: `${player.name} はすでに破産している` };
  }

  const releasedPropertyIds = [...player.ownedPropertyIds];
  const releasedCount = releasedPropertyIds.length;
  let next: GameState = {
    ...state,
    properties: state.properties.map((p) =>
      p.ownerPlayerId === playerId ? { ...p, ownerPlayerId: null } : p,
    ),
  };
  next = updatePlayer(next, playerId, (p) => ({
    ...p,
    ownedPropertyIds: [],
    accruedIncomeTwelfths: 0,
    status: { ...p.status, bankrupt: true },
  }));
  next = recalculateAllNetWorth(next);
  next = addLog(
    next,
    'system',
    `${player.name} は破産した(物件${releasedCount}件を手放して脱落)`,
    playerId,
    { kind: 'bankrupt', playerId, releasedPropertyIds },
  );
  // 手放した物件で、商圏を競っていた他のプレイヤーの相乗効果が成立することがある
  next = logSynergyChanges(state, next);

  // 破産者が本人だった場合、進行中のトレードは成立し得ないため破棄する
  if (
    next.pendingTradeOffer &&
    (next.pendingTradeOffer.fromPlayerId === playerId ||
      next.pendingTradeOffer.toPlayerId === playerId)
  ) {
    next = addLog(next, 'trade', '破産により進行中のトレードオファーは無効になった', undefined, {
      kind: 'trade',
      status: 'cancelled',
      offer: { ...next.pendingTradeOffer, status: 'cancelled' },
    });
    next = { ...next, pendingTradeOffer: null };
  }

  // 残りが1人以下なら続行不能。生存者の前月末までの収益を現金化し、ゲームを終了する
  if (solventPlayers(next).length <= 1) {
    next = addLog(next, 'system', '破産していないプレイヤーが1人以下になったためゲームを終了する');
    next = finalizeGame(next);
  }
  return { ok: true, state: next };
}

/**
 * 所持金イベントとショップの支払い。ショップは事前に現金不足を検査する。
 * - 現金が足りる場合: 全額を支払う
 * - 緊急売却で補える場合は請求を保留し、全件売っても足りない場合だけ破産する
 */
export function chargePlayer(
  state: GameState,
  playerId: PlayerId,
  amount: number,
  description: string,
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  if (state.gameOver) return { ok: false, reason: 'ゲームは終了しました' };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  if (player.status.bankrupt) {
    return { ok: false, reason: `${player.name} は破産しているため支払いできない` };
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, reason: '支払額は0以上でなければならない' };
  }

  if (player.cash < amount) {
    let available = player.cash;
    for (const id of player.ownedPropertyIds) {
      const appraisal = appraiseProperty(state, id);
      if (!appraisal || appraisal.property.ownerPlayerId !== playerId) continue;
      available += salePrice(appraisal, 'emergency');
      if (available >= amount) {
        const pendingPayment = { id: state.nextLogId, playerId, amount, description };
        const next = addLog(
          { ...state, pendingPayment },
          'settlement',
          `${player.name} は ${description} の支払い ${amount}G を保留した(不足 ${amount - player.cash}G)`,
          playerId,
          { kind: 'paymentHeld', playerId, amount },
        );
        return { ok: true, state: next };
      }
    }
  }

  const paid = Math.min(player.cash, amount);
  let next = updatePlayer(state, playerId, (p) => ({ ...p, cash: p.cash - paid }));
  next = addLog(
    next,
    'settlement',
    `${player.name} は ${description} で ${paid}G を支払った`,
    playerId,
    { kind: 'cash', playerId, amount: -paid, ...(paid < amount ? { unpaid: amount - paid } : {}) },
  );
  if (paid < amount) {
    next = addLog(
      next,
      'settlement',
      `${player.name} は ${amount - paid}G を支払えなかった`,
      playerId,
    );
    return declareBankruptcy(next, playerId);
  }
  next = recalculateAllNetWorth(next);
  return { ok: true, state: next };
}

/**
 * 破産プレイヤーの手番を何もせずに終了する。
 * boardgame.io 層の turn.onBegin から呼ばれ、カレンダー進行(endPlayerTurn)は通常どおり行う。
 */
export function skipBankruptPlayerTurn(
  state: GameState,
  isLastPlayerInRound: boolean,
  random: () => number,
): RuleResult {
  const player = findPlayer(state, state.currentPlayerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${state.currentPlayerId} が存在しない` };
  }
  if (!player.status.bankrupt) {
    return { ok: false, reason: `${player.name} は破産していないためスキップできない` };
  }
  const next = addLog(
    state,
    'system',
    `${player.name} は破産しているため手番をスキップした`,
    player.id,
  );
  return endPlayerTurn(next, isLastPlayerInRound, random);
}
