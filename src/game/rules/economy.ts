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
import { addLog, findStation } from './helpers';

/** 年月の比較。a < b なら負、a === b なら 0、a > b なら正 */
export function compareYearMonth(
  a: { year: number; month: number },
  b: { year: number; month: number },
): number {
  return a.year !== b.year ? a.year - b.year : a.month - b.month;
}

export function addMonths(
  base: { year: number; month: number },
  months: number,
): { year: number; month: number } {
  const total = base.year * 12 + (base.month - 1) + months;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

function modifierApplies(
  modifier: EconomicModifier,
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
  return economicState.activeModifiers.filter((m) => modifierApplies(m, regionId, category));
}

/** その物件に効いている収益率倍率(該当 modifier の積) */
export function getYieldMultiplier(
  economicState: EconomicState,
  regionId: RegionId,
  category: Property['category'],
): number {
  return economicState.activeModifiers
    .filter((m) => modifierApplies(m, regionId, category))
    .reduce((acc, m) => acc * m.yieldMultiplier, 1);
}

/** その物件に効いている評価額倍率(該当 modifier の積) */
export function getValueMultiplier(
  economicState: EconomicState,
  regionId: RegionId,
  category: Property['category'],
): number {
  return economicState.activeModifiers
    .filter((m) => modifierApplies(m, regionId, category))
    .reduce((acc, m) => acc * m.valueMultiplier, 1);
}

/** 物件1件の年換算収益。月末にはこの整数の 1/12 を計上する */
export function calculatePropertyIncome(
  property: Property,
  regionId: RegionId,
  economicState: EconomicState,
): number {
  const multiplier = getYieldMultiplier(economicState, regionId, property.category);
  return Math.round(property.price * property.baseYieldRate * multiplier);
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

/** 今月から12月まで保有した場合の見込み。既知のイベントの終了月まで倍率を反映する。 */
export function forecastIncomeTwelfths(
  state: GameState,
  property: Property,
  regionId: RegionId,
): number {
  if (state.gameOver) return 0;
  const { economicState } = state;
  if (economicState.activeModifiers.length === 0) {
    return calculatePropertyIncome(property, regionId, economicState) * (13 - state.currentMonth);
  }
  let total = 0;
  for (let month = state.currentMonth; month <= 12; month++) {
    const activeModifiers = modifiersAt(economicState, { year: state.currentYear, month });
    total += calculatePropertyIncome(property, regionId, { activeModifiers });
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

/** 効果の対象(地域・業種)に当たる物件か */
function effectTargetsProperty(
  event: EconomicEvent,
  regionId: RegionId,
  category: Property['category'],
): boolean {
  return event.effects.some((effect) =>
    effect.target.type === 'region' ? effect.target.id === regionId : effect.target.id === category,
  );
}

/**
 * 経済イベントを適用し、有効な modifier を追加する。
 * durationMonths が n の場合、適用月を含めて n ヶ月効果が続く。
 * 評価額の倍率はすぐに総資産へ効くため、適用後に総資産を再計算する。
 * ログには対象の物件を持っていたプレイヤーごとの件数と総資産の変化を添える(画面の結果表示に使う)。
 */
export function applyEconomicEvent(state: GameState, event: EconomicEvent): RuleResult {
  if (event.effects.length === 0) {
    return { ok: false, reason: `イベント ${event.id} に効果が定義されていない` };
  }

  const expiresAfter =
    event.durationMonths === null
      ? null
      : addMonths({ year: state.currentYear, month: state.currentMonth }, event.durationMonths - 1);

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
      activeModifiers: [...state.economicState.activeModifiers, ...modifiers],
    },
  };
  next = recalculateAllNetWorth(next);

  const impacts: Extract<GameLogDetail, { kind: 'economicEvent' }>['impacts'] = [];
  for (const player of state.players) {
    const propertyCount = player.ownedPropertyIds.filter((propertyId) => {
      const property = state.properties.find((p) => p.id === propertyId);
      const station = property && findStation(state, property.stationId);
      return (
        !!property && !!station && effectTargetsProperty(event, station.regionId, property.category)
      );
    }).length;
    if (propertyCount === 0) continue;
    const after = next.players.find((p) => p.id === player.id);
    impacts.push({
      playerId: player.id,
      propertyCount,
      netWorthChange:
        (after ? calculateNetWorth(next, after) : 0) - calculateNetWorth(state, player),
    });
  }

  next = addLog(
    next,
    'economy',
    `経済イベント発生: ${event.name} — ${event.description}`,
    undefined,
    { kind: 'economicEvent', eventId: event.id, expiresAfter, impacts },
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
