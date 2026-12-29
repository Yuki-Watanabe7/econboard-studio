import type { GameState, PlayerId, Property, Station, StationId, StationType } from '../types';
import { distancesToDestination } from './movement';
import { calculateDestinationReward } from './destination';
import {
  calculatePropertyIncome,
  forecastIncomeTwelfths,
  getModifiersFor,
  getYieldMultiplier,
} from './economy';
import { forecastForProperty } from './news';
import { findPlayer, findStation } from './helpers';
import { previewPurchaseSynergy } from './holdings';
import { evaluatePlayerSynergies } from './synergy';

/**
 * 物件を今の所持金で買えるかの目安。
 * - affordable: 未所有で、所持金が価格以上
 * - short: 未所有だが所持金が足りない(shortfall に不足額)
 * - ownedBySelf / ownedByOther: すでに所有者がいる
 */
export type PurchaseOutlook = 'affordable' | 'short' | 'ownedBySelf' | 'ownedByOther';

export interface PropertyPreview {
  property: Property;
  /** 経済状態の倍率込みの収益率(年間収益 ÷ 現在価格) */
  effectiveYieldRate: number;
  /** 経済状態の倍率込みの年間収益 */
  income: number;
  forecast: number;
  modifiers: ReturnType<typeof getModifiersFor>;
  news: ReturnType<typeof forecastForProperty>;
  outlook: PurchaseOutlook;
  /** outlook が short のときの不足額。それ以外は 0 */
  shortfall: number;
  /**
   * このプレイヤーにとっての相乗効果の加算率(未所有なら買った場合、自分の物件なら今。他の人の物件は 0)。
   * income・forecast は所有者を問わない値で、相乗効果を含めない
   */
  synergyBonus: number;
  /** 未所有の物件を買った場合に、相乗効果で増える年換算収益(保有物件への波及を含む。それ以外は 0) */
  synergyGain: number;
}

export interface ArrivalPreview {
  station: Station;
  stationType: StationType;
  isDestination: boolean;
  /** この駅で止まった後の最短歩数と、現在地から何歩近づくか。経路がない場合は null */
  remainingSteps: number | null;
  stepsCloser: number | null;
  /** 目的地なら到着報酬、そうでなければ 0 */
  destinationReward: number;
  properties: PropertyPreview[];
  /** 未所有で今の所持金で買える物件の数 */
  affordableCount: number;
  /** 未所有の物件の数 */
  unownedCount: number;
}

/**
 * 移動先の候補に着いたら何があるかの参考情報を作る(状態は変えない)。
 * 購入可否は「今の所持金」での目安で、到着時の出来事で所持金が変わると結果も変わりうる。
 * 実際の購入条件は buyProperty が判定する。
 */
export function buildArrivalPreview(
  state: GameState,
  playerId: PlayerId,
  stationId: StationId,
  distances = distancesToDestination(state.map, state.currentDestinationStationId),
): ArrivalPreview | null {
  const station = findStation(state, stationId);
  const player = findPlayer(state, playerId);
  if (!station || !player) return null;

  const ownSynergies = evaluatePlayerSynergies(state, playerId);
  const properties = state.properties
    .filter((p) => p.stationId === station.id)
    .map((property): PropertyPreview => {
      const multiplier = getYieldMultiplier(
        state.economicState,
        station.regionId,
        property.category,
      );
      const income = calculatePropertyIncome(property, station.regionId, state.economicState);
      let outlook: PurchaseOutlook;
      if (property.ownerPlayerId === playerId) outlook = 'ownedBySelf';
      else if (property.ownerPlayerId !== null) outlook = 'ownedByOther';
      else outlook = player.cash >= property.price ? 'affordable' : 'short';
      const purchase =
        property.ownerPlayerId === null
          ? previewPurchaseSynergy(state, playerId, property.id)
          : null;
      const synergyBonus =
        property.ownerPlayerId === playerId
          ? (ownSynergies.bonusByProperty[property.id] ?? 0)
          : (purchase?.bonus ?? 0);
      return {
        property,
        effectiveYieldRate: property.baseYieldRate * multiplier,
        income,
        forecast: Math.round(forecastIncomeTwelfths(state, property, station.regionId) / 12),
        modifiers: getModifiersFor(state.economicState, station.regionId, property.category),
        news: forecastForProperty(state, station.regionId, property.category),
        outlook,
        shortfall: outlook === 'short' ? property.price - player.cash : 0,
        synergyBonus,
        synergyGain: purchase?.synergyGain ?? 0,
      };
    });

  const remainingSteps = distances.get(station.id) ?? null;
  const currentSteps = distances.get(player.currentStationId);
  const isDestination = state.currentDestinationStationId === station.id;
  return {
    station,
    stationType: station.stationType,
    isDestination,
    remainingSteps,
    stepsCloser:
      currentSteps === undefined || remainingSteps === null ? null : currentSteps - remainingSteps,
    destinationReward: isDestination ? calculateDestinationReward(state, playerId) : 0,
    properties,
    affordableCount: properties.filter((p) => p.outlook === 'affordable').length,
    unownedCount: properties.filter((p) => p.property.ownerPlayerId === null).length,
  };
}
