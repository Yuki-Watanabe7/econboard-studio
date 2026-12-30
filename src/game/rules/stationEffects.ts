import type {
  CashEvent,
  EconomicEvent,
  GameState,
  ItemDefinition,
  ItemId,
  PlayerId,
  RuleResult,
} from '../types';
import { applyEconomicEvent, isEventActive, selectEconomicEvent } from './economy';
import { applyCashEvent, selectCashEvent } from './cashEvents';
import { acquireRandomItem } from './items';
import { addLog, findPlayer, findStation, PAYMENT_REQUIRED } from './helpers';

export { selectEconomicEvent };

/**
 * プレイヤーの現在駅の種別に応じた到着効果を解決する。
 * - normal: 何もしない
 * - event: 発生中を除く経済イベントから1件を選んで適用する(候補がなければ追加効果なし)
 * - cashEvent: 登録済み所持金イベントから1件を選んで到着プレイヤーに適用する(未登録なら何もしない)
 * - item: 入手候補からランダムで1つを付与する(所持上限に達している場合は入手できない)
 * - shop: 到着時に自動発生する効果はない(購入は buyShopItem move による能動操作)
 *
 * items / itemPool はアイテム入手マス用。既存呼び出し(イベント/所持金イベントのテスト)を
 * 壊さないよう任意引数とし、省略時は item マスでも何も起きない。
 */
export function resolveStationArrival(
  state: GameState,
  playerId: PlayerId,
  events: EconomicEvent[],
  cashEvents: CashEvent[],
  random: () => number,
  items: ItemDefinition[] = [],
  itemPool: ItemId[] = [],
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  const player = findPlayer(state, playerId);
  if (!player) {
    return { ok: false, reason: `プレイヤー ${playerId} が存在しない` };
  }
  const station = findStation(state, player.currentStationId);
  if (!station) {
    return { ok: false, reason: `駅 ${player.currentStationId} が存在しない` };
  }

  if (station.stationType === 'event') {
    const event = selectEconomicEvent(
      events.filter((e) => !isEventActive(state, e)),
      random,
    );
    if (!event) {
      if (!events.length) return { ok: true, state };
      return {
        ok: true,
        state: addLog(
          state,
          'economy',
          'イベント駅の出来事はすべて発生中。追加の効果なし。',
          undefined,
          { kind: 'economicEventSkipped' },
        ),
      };
    }
    return applyEconomicEvent(state, event);
  }

  if (station.stationType === 'cashEvent') {
    const event = selectCashEvent(cashEvents, random);
    if (!event) {
      return { ok: true, state };
    }
    return applyCashEvent(state, playerId, event);
  }

  if (station.stationType === 'item') {
    return acquireRandomItem(state, playerId, items, itemPool, random);
  }

  // shop マスは到着時の自動効果なし(normal と同様に素通り)
  return { ok: true, state };
}
