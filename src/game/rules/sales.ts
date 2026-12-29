import type { GameState, PlayerId, PropertyId, RuleResult } from '../types';
import { chargePlayer } from './bankruptcy';
import { addLog, findPlayer, updatePlayer } from './helpers';
import { buildHoldings, salePrice } from './holdings';
import { recalculateAllNetWorth } from './economy';
import { diffSynergies, logSynergyChanges } from './synergy';

/** 通常売却は自分の手番のサイコロを振る前か到着後。保留中は該当する請求の緊急売却だけ。 */
export function canSell(state: GameState, playerId: PlayerId): boolean {
  const player = findPlayer(state, playerId);
  if (state.gameOver || !player || player.status.bankrupt || !player.ownedPropertyIds.length)
    return false;
  if (state.pendingPayment) return state.pendingPayment.playerId === playerId;
  return (
    state.currentPlayerId === playerId &&
    (state.turnStage === 'idle' || state.turnStage === 'arrived')
  );
}

/** 1件ずつの見積もりを合算し、まとめて所有を外す。確定した月末分は売主に残る。 */
function planSale(state: GameState, playerId: PlayerId, ids: PropertyId[]) {
  if (!canSell(state, playerId) || !Array.isArray(ids)) return null;
  const selected = new Set(ids);
  if (selected.size !== ids.length) return null;
  const before = buildHoldings(state).find((h) => h.playerId === playerId)!;
  const payment = state.pendingPayment;
  const mode = payment ? 'emergency' : 'normal';
  const quotes = before.properties.map((a) => ({ ...a, priceToSell: salePrice(a, mode) }));
  const sold = quotes.filter(
    (a) => selected.has(a.property.id) && a.property.ownerPlayerId === playerId,
  );
  if (sold.length !== ids.length) return null;
  const proceeds = sold.reduce((sum, a) => sum + a.priceToSell, 0);
  const balance = before.cash + proceeds - (payment?.amount ?? 0);
  const offer = state.pendingTradeOffer;
  const cancelOffer =
    !!offer &&
    [...offer.offeredPropertyIds, ...offer.requestedPropertyIds].some((id) => selected.has(id));
  const released = updatePlayer(state, playerId, (p) => ({
    ...p,
    cash: p.cash + proceeds,
    ownedPropertyIds: p.ownedPropertyIds.filter((id) => !selected.has(id)),
  }));
  const next = recalculateAllNetWorth({
    ...released,
    properties: state.properties.map((p) =>
      selected.has(p.id) ? { ...p, ownerPlayerId: null } : p,
    ),
  });
  return { before, quotes, sold, proceeds, balance, cancelOffer, next, mode } as const;
}

/** 売却後の残りの物件にも新しい相乗効果を反映。請求額は発生時点のまま差し引く。 */
export function previewSale(state: GameState, playerId: PlayerId, ids: PropertyId[]) {
  const plan = planSale(state, playerId, ids);
  if (!plan) return null;
  const { before, quotes, proceeds, balance, cancelOffer, next, mode } = plan;
  const after = buildHoldings(next).find((h) => h.playerId === playerId)!;
  return {
    before,
    quotes,
    proceeds,
    cancelOffer,
    mode,
    shortfall: Math.max(0, -balance),
    cashAfter: balance >= 0 ? balance : null,
    netWorthAfter: balance >= 0 ? after.netWorth - (state.pendingPayment?.amount ?? 0) : null,
    annualIncomeAfter: after.annualIncome,
    expectedPayoutAfter: after.expectedPayout,
    synergyChanges: diffSynergies(state, next),
    canConfirm: ids.length > 0 && balance >= 0,
  };
}

/** 通常売却は paymentId = null。請求の取り違え・再送・不足時の一部売却を拒む。 */
export function sellProperties(
  state: GameState,
  playerId: PlayerId,
  ids: PropertyId[],
  paymentId: number | null,
): RuleResult {
  const payment = state.pendingPayment;
  if ((payment?.id ?? null) !== paymentId) return { ok: false, reason: '対象の請求が一致しません' };
  const plan = planSale(state, playerId, ids);
  if (!plan || !plan.sold.length) return { ok: false, reason: '売却できる物件を選んでください' };
  if (plan.balance < 0) return { ok: false, reason: '支払額に届きません' };
  const { sold, proceeds } = plan;
  const player = findPlayer(state, playerId)!;
  let next = addLog(
    plan.next,
    'sale',
    `${player.name} が ${sold.map((a) => a.property.name).join('、')} を ${proceeds}G で${payment ? '緊急' : ''}売却した`,
    playerId,
    { kind: 'propertiesSold', playerId, propertyIds: [...ids], proceeds, emergency: !!payment },
  );
  next = logSynergyChanges(state, next);
  const offer = state.pendingTradeOffer;
  if (plan.cancelOffer && offer) {
    next = addLog(
      { ...next, pendingTradeOffer: null },
      'trade',
      '売却した物件を含むトレードの提案を取り消した',
      playerId,
      {
        kind: 'trade',
        status: 'cancelled',
        offer: { ...offer, status: 'cancelled' },
      },
    );
  }
  if (payment) {
    return chargePlayer(
      { ...next, pendingPayment: null },
      playerId,
      payment.amount,
      payment.description,
    );
  }
  return { ok: true, state: next };
}
