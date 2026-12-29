import type {
  EconomicModifier,
  GameState,
  PlayerId,
  Property,
  PropertyId,
  Station,
  StationId,
} from '../types';
import {
  accruedIncome,
  assessPropertyValue,
  forecastIncomeTwelfths,
  calculatePropertyIncome,
  getModifiersFor,
  getValueMultiplier,
  getYieldMultiplier,
} from './economy';
import { forecastForProperty } from './news';
import { findStation } from './helpers';
import { GROWTH_DRIFT, RISK_AMPLITUDE } from './propertyValuation';
import { buildFinalRanking } from './settlement';

/**
 * 物件と保有資産の読み取り専用の集計。画面が価格・評価額・収益・順位を示すために使い、状態は変えない。
 *
 * 物件の金額は次の4つを区別する(混同しないよう、画面もこの言葉で示す):
 * - 価格: 購入に必要な額。年次の価格改定(propertyValuation.ts)で恒久的に変わる
 * - 基準価格: ゲーム開始時の価格。価格改定の基準で、ゲーム中は変わらない
 * - 評価額: 価格 × 経済イベントの評価額の倍率。総資産に入る(イベントの期限が切れると価格に戻る)
 * - 年換算収益: 価格 × 基準収益率 × 経済イベントの収益率の倍率。毎月末に1/12を計上する
 * 計算は economy.ts(総資産・決算と同じ関数)に任せ、ここでは並べるだけにする。
 */
export interface PropertyAppraisal {
  property: Property;
  station: Station;
  /** 価格(購入に必要な額) */
  price: number;
  /** 基準価格(ゲーム開始時の価格) */
  basePrice: number;
  /** 基準価格からの変動率(年次の価格改定の累計。0 なら変動なし) */
  priceChangeRate: number;
  /** 経済イベントによる評価額の倍率(1 なら影響なし) */
  valueMultiplier: number;
  /** 評価額 = 価格 × 評価額の倍率(総資産に入る額) */
  value: number;
  /** 基準収益率(物件データの値) */
  baseYieldRate: number;
  /** 経済イベントによる収益率の倍率(1 なら影響なし) */
  yieldMultiplier: number;
  /** 今の収益率 = 基準収益率 × 収益率の倍率 */
  effectiveYieldRate: number;
  /** 今の経済状況での年換算収益 */
  income: number;
  /** 今月から3月末までの収益見込み。個別表示はG、合算には丸める前の値を使う */
  forecast: number;
  news: ReturnType<typeof forecastForProperty>;
  forecastTwelfths: number;
  /** 次の価格改定の成長率と振れ幅。最終年は改定なし */
  revision: { drift: number; amplitude: number } | null;
  /** 経済イベントがない場合の年間収益(価格 × 基準収益率) */
  baseIncome: number;
  /** この物件(地域・業種)に効いている経済イベントの効果(発生した順) */
  modifiers: EconomicModifier[];
}

/** 物件1件の価格・評価額・収益の内訳。物件か駅が見つからなければ null */
export function appraiseProperty(
  state: GameState,
  propertyId: PropertyId,
): PropertyAppraisal | null {
  const property = state.properties.find((p) => p.id === propertyId);
  if (!property) return null;
  const station = findStation(state, property.stationId);
  if (!station) return null;
  const { economicState } = state;
  const forecastTwelfths = forecastIncomeTwelfths(state, property, station.regionId);
  const yieldMultiplier = getYieldMultiplier(economicState, station.regionId, property.category);
  return {
    property,
    station,
    price: property.price,
    basePrice: property.basePrice,
    priceChangeRate:
      property.basePrice > 0 ? (property.price - property.basePrice) / property.basePrice : 0,
    valueMultiplier: getValueMultiplier(economicState, station.regionId, property.category),
    value: assessPropertyValue(property, station.regionId, economicState),
    baseYieldRate: property.baseYieldRate,
    yieldMultiplier,
    effectiveYieldRate: property.baseYieldRate * yieldMultiplier,
    income: calculatePropertyIncome(property, station.regionId, economicState),
    revision:
      state.currentYear < state.gameLengthYears && !state.gameOver
        ? {
            drift: GROWTH_DRIFT[property.growthPotential],
            amplitude: RISK_AMPLITUDE[property.riskLevel],
          }
        : null,
    forecastTwelfths,
    forecast: Math.round(forecastTwelfths / 12),
    baseIncome: Math.round(property.price * property.baseYieldRate),
    news: forecastForProperty(state, station.regionId, property.category),
    modifiers: getModifiersFor(economicState, station.regionId, property.category),
  };
}

/** 駅にある物件の内訳。並びは駅データの propertyIds の順(盤面の所有状況の玉と同じ順) */
export function appraiseStationProperties(
  state: GameState,
  stationId: StationId,
): PropertyAppraisal[] {
  const station = findStation(state, stationId);
  if (!station) return [];
  return station.propertyIds
    .map((id) => appraiseProperty(state, id))
    .filter((a): a is PropertyAppraisal => a !== null);
}

export interface PlayerHoldings {
  playerId: PlayerId;
  cash: number;
  /** 保有物件の評価額の合計 */
  propertyValue: number;
  /** 総資産(Player.netWorth。現金 + 未入金収益 + 評価額の合計で、順位の基準) */
  netWorth: number;
  /** 今の経済状況での年換算収益の合計 */
  annualIncome: number;
  accruedIncome: number;
  /** 未入金収益と今月以降の見込みを合算した入金予想 */
  expectedPayout: number;
  /** 総資産の順位(最終順位と同じ規則: 同額は同順位、破産者は下位) */
  rank: number;
  bankrupt: boolean;
  /** 首位の総資産との差(首位・破産者は 0) */
  gapToLeader: number;
  /** 保有物件(評価額の高い順、同額なら保有した順) */
  properties: PropertyAppraisal[];
}

/** 全プレイヤーの保有資産と順位(プレイヤーの順) */
export function buildHoldings(state: GameState): PlayerHoldings[] {
  const ranking = buildFinalRanking(state);
  const rankOf = new Map(ranking.map((e) => [e.playerId, e.rank]));
  const leader = ranking.find((e) => !e.bankrupt);
  return state.players.map((player) => {
    const properties = player.ownedPropertyIds
      .map((id) => appraiseProperty(state, id))
      .filter((a): a is PropertyAppraisal => a !== null)
      .map((a, order) => ({ a, order }))
      .sort((x, y) => y.a.value - x.a.value || x.order - y.order)
      .map(({ a }) => a);
    const bankrupt = player.status.bankrupt;
    return {
      playerId: player.id,
      cash: player.cash,
      propertyValue: properties.reduce((sum, a) => sum + a.value, 0),
      netWorth: player.netWorth,
      accruedIncome: accruedIncome(player),
      expectedPayout: Math.round(
        properties.reduce((sum, a) => sum + a.forecastTwelfths, player.accruedIncomeTwelfths) / 12,
      ),
      annualIncome: properties.reduce((sum, a) => sum + a.income, 0),
      rank: rankOf.get(player.id) ?? state.players.length,
      bankrupt,
      gapToLeader: bankrupt || !leader ? 0 : Math.max(0, leader.netWorth - player.netWorth),
      properties,
    };
  });
}
