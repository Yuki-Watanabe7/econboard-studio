import { getGameScenario } from '../scenarios';
import type { GameState, Property, RegionId } from '../types';
import { addMonths, compareYearMonth, START_MONTH } from './calendar';
import {
  applyEconomicEvent,
  effectsForProperty,
  isEventActive,
  selectEconomicEvent,
} from './economy';
import { addLog } from './helpers';

export const REALIZATION_CHANCE = 0.6;

export function currentForecast(state: GameState) {
  const forecast = state.economicState.forecast;
  if (!forecast || state.gameOver) return null;
  const event = getGameScenario(state).economicEvents.find((e) => e.id === forecast.eventId);
  return event ? { event, due: forecast.due } : null;
}

/** 金額の計算から独立した、物件に関係する予兆だけを返す。 */
export function forecastForProperty(
  state: GameState,
  regionId: RegionId,
  category: Property['category'],
) {
  const forecast = currentForecast(state);
  if (!forecast) return null;
  const effects = effectsForProperty(forecast.event, regionId, category);
  return effects.length ? { due: forecast.due, effects } : null;
}

/** 開始時と、前月の収益計上・効果失効が済んだ月初に1回だけ呼ぶ。 */
export function updateEconomicNews(state: GameState, random: () => number): GameState {
  if (state.gameOver) return state;
  const now = { year: state.currentYear, month: state.currentMonth };
  const pending = currentForecast(state);
  if (pending) {
    if (compareYearMonth(now, pending.due) < 0) return state;
    if (random() < REALIZATION_CHANCE) {
      const result = applyEconomicEvent(state, pending.event);
      if (!result.ok) throw new Error(result.reason);
      return result.state;
    }
    return addLog(
      { ...state, economicState: { ...state.economicState, forecast: null } },
      'economy',
      `【架空ニュース・予兆外れ】「${pending.event.name}」は発生せず。物件への影響なし。`,
      undefined,
      { kind: 'forecastMissed', eventId: pending.event.id },
    );
  }

  // 4・7・10・1月に発表し、同じ年度の6・9・12・3月に判定する。
  if ((now.month - START_MONTH) % 3 !== 0) return state;
  const events = getGameScenario(state).economicEvents.filter((event) => event.forecastHeadline);
  if (!events.length) return state;
  const candidates = events.filter((event) => !isEventActive(state, event));
  const event = selectEconomicEvent(candidates, random);
  if (!event) {
    return addLog(
      state,
      'economy',
      '【架空ニュース】対象の出来事はすべて発生中。今期は新しい予兆なし。',
      undefined,
      { kind: 'forecastSkipped' },
    );
  }
  const due = addMonths(now, 2);
  return addLog(
    { ...state, economicState: { ...state.economicState, forecast: { eventId: event.id, due } } },
    'economy',
    `【架空ニュース・予兆】${event.forecastHeadline}（${due.year}年目${due.month}月に判定）`,
    undefined,
    { kind: 'forecast', eventId: event.id, due },
  );
}
