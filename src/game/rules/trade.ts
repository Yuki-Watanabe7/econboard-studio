import type { GameState, PlayerId, PropertyId, RuleResult, TradeOffer } from '../types';
import { addLog, findPlayer, updatePlayer, updateProperty, PAYMENT_REQUIRED } from './helpers';
import { recalculateAllNetWorth } from './settlement';
import { logSynergyChanges } from './synergy';

export interface TradeOfferInput {
  fromPlayerId: PlayerId;
  toPlayerId: PlayerId;
  offeredCash: number;
  requestedCash: number;
  offeredPropertyIds: PropertyId[];
  requestedPropertyIds: PropertyId[];
  /** 省略時はプレイヤー人数ぶんのターン(=一巡)で失効 */
  expiresOnTurn?: number;
}

function playerOwnsAll(state: GameState, playerId: PlayerId, propertyIds: PropertyId[]): boolean {
  return propertyIds.every((id) =>
    state.properties.some((p) => p.id === id && p.ownerPlayerId === playerId),
  );
}

/**
 * トレードオファーを作れるかの検査。作れないときは理由を返す(作れるなら null)。
 * createTradeOffer と、画面が提案前に理由を示す判定(turnActions.ts)の両方が使う。
 */
export function validateTradeOffer(state: GameState, input: TradeOfferInput): string | null {
  if (state.pendingPayment) return PAYMENT_REQUIRED;
  const from = findPlayer(state, input.fromPlayerId);
  const to = findPlayer(state, input.toPlayerId);
  if (!from || !to) {
    return '存在しないプレイヤーが指定されている';
  }
  if (from.id === to.id) {
    return '自分自身とは取引できない';
  }
  if (from.status.bankrupt || to.status.bankrupt) {
    return '破産したプレイヤーはトレードに参加できない';
  }
  if (state.pendingTradeOffer && state.pendingTradeOffer.status === 'pending') {
    return '未解決のトレードオファーがすでに存在する';
  }
  if (
    !Number.isInteger(input.offeredCash) ||
    !Number.isInteger(input.requestedCash) ||
    input.offeredCash < 0 ||
    input.requestedCash < 0
  ) {
    return '現金額は0以上の整数でなければならない';
  }
  const hasContent =
    input.offeredCash > 0 ||
    input.requestedCash > 0 ||
    input.offeredPropertyIds.length > 0 ||
    input.requestedPropertyIds.length > 0;
  if (!hasContent) {
    return '空のオファーは作成できない';
  }
  if (!playerOwnsAll(state, from.id, input.offeredPropertyIds)) {
    return '提示した物件の中に自分が所有していないものがある';
  }
  if (!playerOwnsAll(state, to.id, input.requestedPropertyIds)) {
    return '要求した物件の中に相手が所有していないものがある';
  }
  if (from.cash < input.offeredCash) {
    return '提示額が所持金を超えている';
  }
  return null;
}

/** トレードオファーを作成し pending 状態にする(同時に有効なのは1件のみ) */
export function createTradeOffer(state: GameState, input: TradeOfferInput): RuleResult {
  const invalid = validateTradeOffer(state, input);
  if (invalid !== null) {
    return { ok: false, reason: invalid };
  }
  const from = findPlayer(state, input.fromPlayerId)!;
  const to = findPlayer(state, input.toPlayerId)!;

  const offer: TradeOffer = {
    id: `trade-${state.nextTradeOfferId}`,
    fromPlayerId: from.id,
    toPlayerId: to.id,
    offeredCash: input.offeredCash,
    requestedCash: input.requestedCash,
    offeredPropertyIds: [...input.offeredPropertyIds],
    requestedPropertyIds: [...input.requestedPropertyIds],
    status: 'pending',
    expiresOnTurn: input.expiresOnTurn ?? state.turnNumber + state.players.length,
  };

  let next: GameState = {
    ...state,
    pendingTradeOffer: offer,
    nextTradeOfferId: state.nextTradeOfferId + 1,
  };
  next = addLog(
    next,
    'trade',
    `${from.name} が ${to.name} にトレードを提案した(提示 ${offer.offeredCash}G + 物件${offer.offeredPropertyIds.length}件 / 要求 ${offer.requestedCash}G + 物件${offer.requestedPropertyIds.length}件)`,
    from.id,
    { kind: 'trade', status: 'proposed', offer },
  );
  return { ok: true, state: next };
}

/**
 * オファーを受諾できるかの検査。できないときは理由を返す(できるなら null)。
 * 提案の後に所持金や物件の持ち主が変わると、受諾できなくなることがある。
 */
export function validateTradeAcceptance(state: GameState, offerId: string): string | null {
  if (state.pendingPayment) return PAYMENT_REQUIRED;
  const offer = state.pendingTradeOffer;
  if (!offer || offer.id !== offerId || offer.status !== 'pending') {
    return '対象のオファーが存在しないか、すでに解決済み';
  }
  if (offer.expiresOnTurn < state.turnNumber) {
    return 'オファーは期限切れになっている';
  }
  const from = findPlayer(state, offer.fromPlayerId);
  const to = findPlayer(state, offer.toPlayerId);
  if (!from || !to) {
    return '取引相手が存在しない';
  }
  if (from.status.bankrupt || to.status.bankrupt) {
    return '破産したプレイヤーはトレードに参加できない';
  }
  if (from.cash < offer.offeredCash) {
    return '提案者の現金が不足している';
  }
  if (to.cash < offer.requestedCash) {
    return '受諾側の現金が不足している';
  }
  if (!playerOwnsAll(state, from.id, offer.offeredPropertyIds)) {
    return '提示物件の所有状況が変わっている';
  }
  if (!playerOwnsAll(state, to.id, offer.requestedPropertyIds)) {
    return '要求物件の所有状況が変わっている';
  }
  return null;
}

/** オファーを受諾し、現金と物件所有権を交換する。相乗効果の段階が変われば記録する */
export function acceptTradeOffer(state: GameState, offerId: string): RuleResult {
  const invalid = validateTradeAcceptance(state, offerId);
  if (invalid !== null) {
    return { ok: false, reason: invalid };
  }
  const offer = state.pendingTradeOffer!;
  const from = findPlayer(state, offer.fromPlayerId)!;
  const to = findPlayer(state, offer.toPlayerId)!;

  let next = updatePlayer(state, from.id, (p) => ({
    ...p,
    cash: p.cash - offer.offeredCash + offer.requestedCash,
    ownedPropertyIds: [
      ...p.ownedPropertyIds.filter((id) => !offer.offeredPropertyIds.includes(id)),
      ...offer.requestedPropertyIds,
    ],
  }));
  next = updatePlayer(next, to.id, (p) => ({
    ...p,
    cash: p.cash + offer.offeredCash - offer.requestedCash,
    ownedPropertyIds: [
      ...p.ownedPropertyIds.filter((id) => !offer.requestedPropertyIds.includes(id)),
      ...offer.offeredPropertyIds,
    ],
  }));
  for (const propertyId of offer.offeredPropertyIds) {
    next = updateProperty(next, propertyId, (p) => ({ ...p, ownerPlayerId: offer.toPlayerId }));
  }
  for (const propertyId of offer.requestedPropertyIds) {
    next = updateProperty(next, propertyId, (p) => ({ ...p, ownerPlayerId: offer.fromPlayerId }));
  }
  next = { ...next, pendingTradeOffer: null };
  next = recalculateAllNetWorth(next);
  next = addLog(next, 'trade', `${to.name} がトレードを受諾した`, to.id, {
    kind: 'trade',
    status: 'accepted',
    offer: { ...offer, status: 'accepted' },
  });
  next = logSynergyChanges(state, next);
  return { ok: true, state: next };
}

/** オファーを拒否する */
export function rejectTradeOffer(state: GameState, offerId: string): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  const offer = state.pendingTradeOffer;
  if (!offer || offer.id !== offerId || offer.status !== 'pending') {
    return { ok: false, reason: '対象のオファーが存在しないか、すでに解決済み' };
  }
  const to = findPlayer(state, offer.toPlayerId);
  let next: GameState = { ...state, pendingTradeOffer: null };
  next = addLog(
    next,
    'trade',
    `${to?.name ?? offer.toPlayerId} がトレードを拒否した`,
    offer.toPlayerId,
    { kind: 'trade', status: 'rejected', offer: { ...offer, status: 'rejected' } },
  );
  return { ok: true, state: next };
}
