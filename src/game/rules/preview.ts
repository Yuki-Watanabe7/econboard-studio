import type { GameState, PlayerId, Property, Station, StationId, StationType } from '../types';
import { calculateDestinationReward } from './destination';
import {
  calculatePropertyIncome,
  forecastIncomeTwelfths,
  getModifiersFor,
  getYieldMultiplier,
} from './economy';
import { forecastForProperty } from './news';
import { findPlayer, findStation } from './helpers';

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
}

export interface ArrivalPreview {
  station: Station;
  stationType: StationType;
  isDestination: boolean;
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
): ArrivalPreview | null {
  const station = findStation(state, stationId);
  const player = findPlayer(state, playerId);
  if (!station || !player) return null;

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
      return {
        property,
        effectiveYieldRate: property.baseYieldRate * multiplier,
        income,
        forecast: Math.round(forecastIncomeTwelfths(state, property, station.regionId) / 12),
        modifiers: getModifiersFor(state.economicState, station.regionId, property.category),
        news: forecastForProperty(state, station.regionId, property.category),
        outlook,
        shortfall: outlook === 'short' ? property.price - player.cash : 0,
      };
    });

  const isDestination = state.currentDestinationStationId === station.id;
  return {
    station,
    stationType: station.stationType,
    isDestination,
    destinationReward: isDestination ? calculateDestinationReward(state, playerId) : 0,
    properties,
    affordableCount: properties.filter((p) => p.outlook === 'affordable').length,
    unownedCount: properties.filter((p) => p.property.ownerPlayerId === null).length,
  };
}
