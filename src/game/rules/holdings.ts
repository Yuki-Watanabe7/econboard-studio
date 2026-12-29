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
import { findPlayer, findStation } from './helpers';
import { GROWTH_DRIFT, RISK_AMPLITUDE } from './propertyValuation';
import { buildFinalRanking } from './settlement';
import {
  diffSynergyLists,
  evaluatePlayerSynergies,
  evaluateSynergies,
  industryGroupOf,
  withOwner,
  type AreaSynergy,
  type IndustrySynergy,
  type PlayerSynergies,
  type SynergyChange,
} from './synergy';

/**
 * 物件と保有資産の読み取り専用の集計。画面が価格・評価額・収益・順位を示すために使い、状態は変えない。
 *
 * 物件の金額は次の4つを区別する(混同しないよう、画面もこの言葉で示す):
 * - 価格: 購入に必要な額。年次の価格改定(propertyValuation.ts)で恒久的に変わる
 * - 基準価格: ゲーム開始時の価格。価格改定の基準で、ゲーム中は変わらない
 * - 評価額: 価格 × 経済イベントの評価額の倍率。総資産に入る(イベントの期限が切れると価格に戻る)
 * - 年換算収益: 価格 × 基準収益率 × 経済イベントの収益率の倍率 × (1 + 所有者の相乗効果)。毎月末に1/12を計上する
 * 計算は economy.ts・synergy.ts(総資産・決算と同じ関数)に任せ、ここでは並べるだけにする。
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
  /** 所有者の相乗効果による収益の加算率(0.2 = +20%。未所有・不成立なら 0) */
  synergyBonus: number;
  /** 今の収益率 = 基準収益率 × 収益率の倍率 × (1 + 相乗効果) */
  effectiveYieldRate: number;
  /** 今の経済状況・相乗効果での年換算収益 */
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

/**
 * 物件1件の価格・評価額・収益の内訳。物件か駅が見つからなければ null。
 * 収益と見込みには所有者の相乗効果を含める(未所有なら含めない)。ownerSynergies は所有者の相乗効果で、
 * 省略すると求める(一覧で何度も呼ぶときは渡す)。
 */
export function appraiseProperty(
  state: GameState,
  propertyId: PropertyId,
  ownerSynergies?: PlayerSynergies,
): PropertyAppraisal | null {
  const property = state.properties.find((p) => p.id === propertyId);
  if (!property) return null;
  const station = findStation(state, property.stationId);
  if (!station) return null;
  const { economicState } = state;
  const owner = property.ownerPlayerId;
  const synergies =
    owner === null
      ? null
      : ownerSynergies?.playerId === owner
        ? ownerSynergies
        : evaluatePlayerSynergies(state, owner);
  const basis = synergies?.basisByProperty[property.id] ?? null;
  const synergyBonus = synergies?.bonusByProperty[property.id] ?? 0;
  const forecastTwelfths = forecastIncomeTwelfths(state, property, station.regionId, basis);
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
    synergyBonus,
    effectiveYieldRate: property.baseYieldRate * yieldMultiplier * (1 + synergyBonus),
    income: calculatePropertyIncome(property, station.regionId, economicState, synergyBonus),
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
  const synergies = evaluateSynergies(state);
  const ofOwner = (id: PropertyId) => {
    const owner = state.properties.find((p) => p.id === id)?.ownerPlayerId;
    return synergies.find((s) => s.playerId === owner);
  };
  return station.propertyIds
    .map((id) => appraiseProperty(state, id, ofOwner(id)))
    .filter((a): a is PropertyAppraisal => a !== null);
}

// 評価額が高騰していても、買い直しを繰り返して利益が出ないようにする。
export const SALE_PERCENT = { normal: 90, emergency: 70 } as const;

export function salePrice(appraisal: PropertyAppraisal, mode: keyof typeof SALE_PERCENT): number {
  return Math.floor((Math.min(appraisal.price, appraisal.value) * SALE_PERCENT[mode]) / 100);
}

export interface PlayerHoldings {
  playerId: PlayerId;
  cash: number;
  /** 保有物件の評価額の合計 */
  propertyValue: number;
  /** 総資産(Player.netWorth。現金 + 未入金収益 + 評価額の合計で、順位の基準) */
  netWorth: number;
  /** 今の経済状況・相乗効果での年換算収益の合計 */
  annualIncome: number;
  /** そのうち相乗効果による分(相乗効果がない場合との差) */
  synergyIncome: number;
  /** 商圏・産業の相乗効果(synergy.ts) */
  synergies: PlayerSynergies;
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
  const allSynergies = evaluateSynergies(state);
  return state.players.map((player, index) => {
    const synergies = allSynergies[index];
    const properties = player.ownedPropertyIds
      .map((id) => appraiseProperty(state, id, synergies))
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
      synergyIncome: properties.reduce(
        (sum, a) =>
          sum +
          a.income -
          calculatePropertyIncome(a.property, a.station.regionId, state.economicState),
        0,
      ),
      synergies,
      rank: rankOf.get(player.id) ?? state.players.length,
      bankrupt,
      gapToLeader: bankrupt || !leader ? 0 : Math.max(0, leader.netWorth - player.netWorth),
      properties,
    };
  });
}

/**
 * プレイヤーの保有物件の年換算収益の合計。withSynergy が false なら相乗効果を除く。
 * 物件・駅は呼び出し側で一度だけ索引にする(価格・業種・駅は所有者によらないため、購入前後で同じ索引を使える)。
 */
function portfolioIncome(
  state: GameState,
  synergies: PlayerSynergies,
  lookup: { properties: Map<PropertyId, Property>; stations: Map<StationId, Station> },
  withSynergy = true,
): number {
  const player = findPlayer(state, synergies.playerId);
  if (!player) return 0;
  return player.ownedPropertyIds.reduce((sum, id) => {
    const property = lookup.properties.get(id);
    const station = property && lookup.stations.get(property.stationId);
    if (!property || !station) return sum;
    const bonus = withSynergy ? (synergies.bonusByProperty[id] ?? 0) : 0;
    return sum + calculatePropertyIncome(property, station.regionId, state.economicState, bonus);
  }, 0);
}

/** 未所有の物件を買った場合の相乗効果の見込み(購入カード・移動先の候補で使う) */
export interface PurchaseSynergyPreview {
  /** 購入後にこの物件に効く相乗効果の加算率(上限・停止込み) */
  bonus: number;
  /** 購入後の、この物件の商圏(地域)と産業(グループ) */
  area: AreaSynergy | null;
  industry: IndustrySynergy | null;
  /** 購入する人の段階の変化 */
  changes: SynergyChange[];
  /** 他のプレイヤーの段階の変化(商圏で駅の数を上回り、不成立にするなど) */
  rivalChanges: SynergyChange[];
  /** 購入による年換算収益の増加(この物件の収益と、保有物件への相乗効果の波及の合計) */
  incomeGain: number;
  /** そのうち相乗効果による分 */
  synergyGain: number;
  /** 他のプレイヤーの年換算収益の変化(変わる人だけ) */
  rivalIncomeChanges: { playerId: PlayerId; amount: number }[];
  /** 購入後、3月末までの見込み(相乗効果込み) */
  forecast: number;
}

/**
 * 未所有の物件を playerId が今買った場合に、相乗効果と年換算収益がどう変わるか。状態は変えない。
 * 年換算収益は今の価格・経済イベントで計算し、月末の計上と同じ関数を使う。所有済みなら null。
 */
export function previewPurchaseSynergy(
  state: GameState,
  playerId: PlayerId,
  propertyId: PropertyId,
): PurchaseSynergyPreview | null {
  const property = state.properties.find((p) => p.id === propertyId);
  const station = property && findStation(state, property.stationId);
  if (!property || !station || property.ownerPlayerId !== null || !findPlayer(state, playerId)) {
    return null;
  }
  const after = withOwner(state, playerId, propertyId);
  const before = evaluateSynergies(state);
  const next = evaluateSynergies(after);
  const index = state.players.findIndex((p) => p.id === playerId);
  const mine = next[index];
  const group = industryGroupOf(property.category);
  const changes = diffSynergyLists(before, next, after);
  const lookup = {
    properties: new Map(state.properties.map((p) => [p.id, p])),
    stations: new Map(state.map.stations.map((s) => [s.id, s])),
  };
  const incomeAfter = portfolioIncome(after, mine, lookup);
  const incomeBefore = portfolioIncome(state, before[index], lookup);
  const synergyAfter = incomeAfter - portfolioIncome(after, mine, lookup, false);
  const synergyBefore = incomeBefore - portfolioIncome(state, before[index], lookup, false);
  const rivalIncomeChanges = state.players.flatMap((p, i) => {
    // 相乗効果の段階が変わらない人の収益は変わらない
    if (i === index || !changes.some((c) => c.playerId === p.id)) return [];
    const amount =
      portfolioIncome(after, next[i], lookup) - portfolioIncome(state, before[i], lookup);
    return amount === 0 ? [] : [{ playerId: p.id, amount }];
  });
  return {
    bonus: mine.bonusByProperty[propertyId] ?? 0,
    area: mine.areas.find((a) => a.id === station.regionId) ?? null,
    industry: (group && mine.industries.find((i) => i.id === group.id)) ?? null,
    changes: changes.filter((c) => c.playerId === playerId),
    rivalChanges: changes.filter((c) => c.playerId !== playerId),
    incomeGain: incomeAfter - incomeBefore,
    synergyGain: synergyAfter - synergyBefore,
    rivalIncomeChanges,
    forecast: Math.round(
      forecastIncomeTwelfths(
        after,
        { ...property, ownerPlayerId: playerId },
        station.regionId,
        mine.basisByProperty[propertyId] ?? null,
      ) / 12,
    ),
  };
}
