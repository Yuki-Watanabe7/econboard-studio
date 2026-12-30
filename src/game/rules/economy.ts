import type {
  EconomicEvent,
  EconomicModifier,
  EconomicState,
  GameLogDetail,
  GameState,
  Player,
  Property,
  RegionId,
  RuleResult,
} from '../types';
import { addMonths, compareYearMonth, monthsUntilSettlement } from './calendar';
import { addLog, findStation, PAYMENT_REQUIRED } from './helpers';
import { synergyBonusAt, type SynergyBasis } from './synergy';

export { addMonths, compareYearMonth };

function effectApplies(
  modifier: Pick<EconomicModifier, 'target'>,
  regionId: RegionId,
  category: Property['category'],
): boolean {
  if (modifier.target.type === 'region') {
    return modifier.target.id === regionId;
  }
  return modifier.target.id === category;
}

/** その物件(地域・業種)に効いている経済イベントの効果(発生した順) */
export function getModifiersFor(
  economicState: EconomicState,
  regionId: RegionId,
  category: Property['category'],
): EconomicModifier[] {
  return economicState.activeModifiers.filter((m) => effectApplies(m, regionId, category));
}

/** その物件に効いている収益率倍率(該当 modifier の積) */
export function getYieldMultiplier(
  economicState: EconomicState,
  regionId: RegionId,
  category: Property['category'],
): number {
  return economicState.activeModifiers
    .filter((m) => effectApplies(m, regionId, category))
    .reduce((acc, m) => acc * m.yieldMultiplier, 1);
}

/** その物件に効いている評価額倍率(該当 modifier の積) */
export function getValueMultiplier(
  economicState: EconomicState,
  regionId: RegionId,
  category: Property['category'],
): number {
  return economicState.activeModifiers
    .filter((m) => effectApplies(m, regionId, category))
    .reduce((acc, m) => acc * m.valueMultiplier, 1);
}

/**
 * 物件1件の年換算収益。月末にはこの整数の 1/12 を計上する。
 * synergyBonus は所有者の相乗効果の加算率(synergy.ts。0.2 = +20%)で、経済イベントの倍率と掛け合わせる。
 */
export function calculatePropertyIncome(
  property: Property,
  regionId: RegionId,
  economicState: EconomicState,
  synergyBonus = 0,
): number {
  const multiplier = getYieldMultiplier(economicState, regionId, property.category);
  return Math.round(property.price * property.baseYieldRate * multiplier * (1 + synergyBonus));
}

/** 物件1件の現在評価額(経済状態の倍率込み) */
export function assessPropertyValue(
  property: Property,
  regionId: RegionId,
  economicState: EconomicState,
): number {
  const multiplier = getValueMultiplier(economicState, regionId, property.category);
  return Math.round(property.price * multiplier);
}

/** 未入金収益はプレイヤーの合計を表示・入金するときだけ整数Gに丸める */
export function accruedIncome(player: Player): number {
  return Math.round(player.accruedIncomeTwelfths / 12);
}

/**
 * 今月から3月末まで保有した場合の見込み。既知のイベントの終了月まで倍率を反映する。
 * synergy を渡すと、今の組み合わせのまま持ち続けた場合の相乗効果を、各月の経済イベントによる停止込みで加える。
 */
export function forecastIncomeTwelfths(
  state: GameState,
  property: Property,
  regionId: RegionId,
  synergy: SynergyBasis | null = null,
): number {
  if (state.gameOver) return 0;
  const { economicState } = state;
  const months = monthsUntilSettlement(state.currentMonth);
  const bonusAt = (activeModifiers: EconomicModifier[]) =>
    synergy ? synergyBonusAt(synergy, activeModifiers) : 0;
  if (economicState.activeModifiers.length === 0) {
    return calculatePropertyIncome(property, regionId, economicState, bonusAt([])) * months;
  }
  let total = 0;
  const now = { year: state.currentYear, month: state.currentMonth };
  for (let offset = 0; offset < months; offset++) {
    const activeModifiers = modifiersAt(economicState, addMonths(now, offset));
    total += calculatePropertyIncome(
      property,
      regionId,
      { activeModifiers },
      bonusAt(activeModifiers),
    );
  }
  return total;
}

/** プレイヤーの総資産 = 現金 + 未入金収益 + 保有物件の現在評価額 */
export function calculateNetWorth(state: GameState, player: Player): number {
  const assetValue = player.ownedPropertyIds.reduce((sum, propertyId) => {
    const property = state.properties.find((p) => p.id === propertyId);
    if (!property) return sum;
    const station = findStation(state, property.stationId);
    if (!station) return sum;
    return sum + assessPropertyValue(property, station.regionId, state.economicState);
  }, 0);
  return player.cash + accruedIncome(player) + assetValue;
}

/** 全プレイヤーの netWorth を再計算する */
export function recalculateAllNetWorth(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, netWorth: calculateNetWorth(state, p) })),
  };
}

/** 予兆と発生後の影響集計で同じ地域・業種の判定を使う。 */
export function effectsForProperty(
  event: EconomicEvent,
  regionId: RegionId,
  category: Property['category'],
) {
  return event.effects.filter((effect) => effectApplies(effect, regionId, category));
}

/** イベント駅と予兆で共通の一様抽選。 */
export function selectEconomicEvent(
  events: EconomicEvent[],
  random: () => number,
): EconomicEvent | null {
  if (events.length === 0) {
    return null;
  }
  const index = Math.min(Math.floor(random() * events.length), events.length - 1);
  return events[index];
}

export function isEventActive(state: GameState, event: EconomicEvent) {
  return state.economicState.activeModifiers.some((m) => m.sourceEventId === event.id);
}

/**
 * 経済イベントを適用し、有効な modifier を追加する。
 * durationMonths が n の場合、適用月を含めて n ヶ月効果が続く。
 * 評価額の倍率はすぐに総資産へ効くため、適用後に総資産を再計算する。
 * ログには対象の物件を持っていたプレイヤーごとの件数と総資産の変化を添える(画面の結果表示に使う)。
 */
export function applyEconomicEvent(state: GameState, event: EconomicEvent): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  if (event.effects.length === 0) {
    return { ok: false, reason: `イベント ${event.id} に効果が定義されていない` };
  }

  if (isEventActive(state, event)) {
    return { ok: false, reason: `${event.name} はすでに発生中` };
  }
  const now = { year: state.currentYear, month: state.currentMonth };
  const forecast = state.economicState.forecast;
  let forecastResult: 'early' | 'realized' | undefined;
  if (forecast?.eventId === event.id) {
    forecastResult = compareYearMonth(now, forecast.due) < 0 ? 'early' : 'realized';
  }
  const expiresAfter =
    event.durationMonths === null ? null : addMonths(now, event.durationMonths - 1);

  const modifiers: EconomicModifier[] = event.effects.map((effect) => ({
    sourceEventId: event.id,
    target: { ...effect.target },
    yieldMultiplier: effect.yieldMultiplier ?? 1,
    valueMultiplier: effect.valueMultiplier ?? 1,
    expiresAfter,
  }));

  let next: GameState = {
    ...state,
    economicState: {
      ...state.economicState,
      forecast: forecastResult ? null : (forecast ?? null),
      activeModifiers: [...state.economicState.activeModifiers, ...modifiers],
    },
  };
  next = recalculateAllNetWorth(next);

  const impacts: Extract<GameLogDetail, { kind: 'economicEvent' }>['impacts'] = [];
  for (const player of state.players) {
    let propertyCount = 0;
    let yieldTrend: 'up' | 'down' | 'mixed' | undefined;
    for (const propertyId of player.ownedPropertyIds) {
      const property = state.properties.find((p) => p.id === propertyId);
      const station = property && findStation(state, property.stationId);
      if (!property || !station) continue;
      const effects = effectsForProperty(event, station.regionId, property.category);
      if (!effects.length) continue;
      propertyCount++;
      // 同一物件に地域と業種が重なる場合も、実際の合成倍率の向きで数える。
      const beforeYield = getYieldMultiplier(
        state.economicState,
        station.regionId,
        property.category,
      );
      const afterYield = getYieldMultiplier(
        next.economicState,
        station.regionId,
        property.category,
      );
      if (beforeYield === afterYield) continue;
      const trend = afterYield > beforeYield ? 'up' : 'down';
      yieldTrend = yieldTrend && yieldTrend !== trend ? 'mixed' : trend;
    }
    if (propertyCount === 0) continue;
    const after = next.players.find((p) => p.id === player.id);
    impacts.push({
      playerId: player.id,
      propertyCount,
      ...(yieldTrend ? { yieldTrend } : {}),
      netWorthChange:
        (after ? calculateNetWorth(next, after) : 0) - calculateNetWorth(state, player),
    });
  }

  const prefix =
    forecastResult === 'early' ? '予兆が早期に実現・' : forecastResult ? '予兆が実現・' : '';
  next = addLog(
    next,
    'economy',
    `${prefix}経済イベント発生: ${event.name} — ${event.description}`,
    undefined,
    {
      kind: 'economicEvent',
      eventId: event.id,
      expiresAfter,
      impacts,
      ...(forecastResult ? { forecastResult } : {}),
    },
  );
  return { ok: true, state: next };
}

function modifiersAt(economy: EconomicState, month: { year: number; month: number }) {
  return economy.activeModifiers.filter(
    (m) => m.expiresAfter === null || compareYearMonth(m.expiresAfter, month) >= 0,
  );
}

/** 現在の年月を過ぎた modifier を取り除く(settleMonth から呼ばれる) */
export function expireModifiers(state: GameState): GameState {
  const now = { year: state.currentYear, month: state.currentMonth };
  const remaining = modifiersAt(state.economicState, now);
  if (remaining.length === state.economicState.activeModifiers.length) {
    return state;
  }
  return {
    ...state,
    economicState: { ...state.economicState, activeModifiers: remaining },
  };
}
