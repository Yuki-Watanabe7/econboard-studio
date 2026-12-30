import type { GameState, PlayerId, PropertyId, RuleResult } from '../types';
import {
  addLog,
  findPlayer,
  findProperty,
  updatePlayer,
  updateProperty,
  PAYMENT_REQUIRED,
} from './helpers';
import { recalculateAllNetWorth } from './settlement';
import { logSynergyChanges } from './synergy';

/** 優待は購入時の支払額だけを下げる。評価・収益・売却は従来どおり物件価格が基準。 */
export function purchasePrice(price: number, limit = 0): number {
  return price - Math.min(Math.floor(price / 10), limit);
}

/**
 * 物件を購入する。
 * 条件: 物件が存在する / 未所有 / プレイヤーがその駅にいる / 現金が足りる
 * 相乗効果の段階が変われば(購入した人・商圏で競う他のプレイヤー)、購入のログの後に記録する。
 */
export function buyProperty(
  state: GameState,
  playerId: PlayerId,
  propertyId: PropertyId,
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  if (player.status.bankrupt) {
    return { ok: false, reason: `${player.name} は破産しているため購入できない` };
  }
  const property = findProperty(state, propertyId);
  if (!property) {
    return { ok: false, reason: `物件 ${propertyId} が存在しない` };
  }
  if (property.ownerPlayerId !== null) {
    return { ok: false, reason: `${property.name} はすでに所有されている` };
  }
  if (player.currentStationId !== property.stationId) {
    return { ok: false, reason: `${property.name} は現在いる駅の物件ではない` };
  }
  const price = purchasePrice(
    property.price,
    playerId === state.currentPlayerId ? state.purchaseDiscountLimit : 0,
  );
  if (player.cash < price) {
    return { ok: false, reason: `現金が足りない(必要 ${price}G / 所持 ${player.cash}G)` };
  }

  let next = updatePlayer(state, playerId, (p) => ({
    ...p,
    cash: p.cash - price,
    ownedPropertyIds: [...p.ownedPropertyIds, propertyId],
  }));
  if (state.purchaseDiscountLimit && playerId === state.currentPlayerId)
    next = { ...next, purchaseDiscountLimit: 0 };
  next = updateProperty(next, propertyId, (p) => ({ ...p, ownerPlayerId: playerId }));
  next = recalculateAllNetWorth(next);
  next = addLog(
    next,
    'purchase',
    `${player.name} が ${property.name} を ${price}G で購入した`,
    playerId,
    { kind: 'propertyBought', playerId, propertyId, price },
  );
  next = logSynergyChanges(state, next);
  return { ok: true, state: next };
}
