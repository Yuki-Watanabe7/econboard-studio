import { describe, expect, it, vi } from 'vitest';
import { createInitialState, INITIAL_CASH } from '../initialState';
import { getGameScenario } from '../scenarios';
import { advanceMonth } from '../rules/settlement';
import { buildHoldings } from '../rules/holdings';
import { buildArrivalPreview } from '../rules/preview';
import { currentForecast, forecastForProperty } from '../rules/news';
import { applyEconomicEvent } from '../rules/economy';
import type { GameState } from '../types';
import { resolveStationArrival } from '../rules/stationEffects';
import { updatePlayer } from '../rules/helpers';
import { giveProperty, setupState } from './testUtils';

const drawFirst = () => 0;
const miss = () => 0.99;
const seafood = 'prop-harbor-seafood';
const department = 'prop-central-department';

function tick(state: GameState, months: number, draw = miss) {
  for (let i = 0; i < months; i++) state = advanceMonth(state, draw);
  return state;
}

describe('経済ニュース', () => {
  it('予兆は移動先と保有物件で確認でき、判定までは見込みや評価額に含めない', () => {
    const state = giveProperty(setupState(), '0', seafood);
    const outlook = currentForecast(state)!;
    expect(outlook.due).toEqual({ year: 1, month: 6 });
    expect(outlook.event.forecastHeadline).toBeTruthy();
    const assets = buildHoldings(state)[0];
    expect(assets.expectedPayout).toBe(162);
    expect(assets.properties[0]).toMatchObject({
      value: 900,
      income: 162,
      modifiers: [],
      news: { effects: outlook.event.effects },
    });
    const preview = buildArrivalPreview(state, '0', assets.properties[0].station.id)!;
    expect(preview.properties.find((p) => p.property.id === seafood)?.news).toEqual(
      assets.properties[0].news,
    );
    expect(forecastForProperty(state, 'midtown', 'food')).toBeNull();
    expect(state.economicState.activeModifiers).toEqual([]);
  });

  it('6月に実現すると6月末から増収。翌年5月分まで計上して6月に失効する', () => {
    const start = giveProperty(setupState(), '0', seafood);
    const may = tick(start, 1);
    expect(may.economicState.forecast).toEqual(start.economicState.forecast);
    const june = advanceMonth(may, () => 0.599);
    expect(currentForecast(june)).toBeNull();
    expect(june.economicState.activeModifiers).toMatchObject([
      { yieldMultiplier: 1.5, expiresAfter: { year: 2, month: 5 } },
    ]);
    expect(june.logs.at(-1)?.detail).toMatchObject({
      kind: 'economicEvent',
      forecastResult: 'realized',
    });
    expect(june.players[0].accruedIncomeTwelfths).toBe(162 * 2);
    const march = tick(june, 9, miss);
    const april = advanceMonth(march, () => 0.5);
    expect(april.players[0].cash).toBe(INITIAL_CASH + Math.round((2 * 162 + 10 * 243) / 12));
    const mayNextYear = tick(april, 1);
    expect(mayNextYear.economicState.activeModifiers).toHaveLength(1);
    expect(tick(mayNextYear, 1).economicState.activeModifiers).toHaveLength(0);
  });

  it('判定が外れると倍率を追加せず、7月に次の予兆を発表する', () => {
    const may = tick(setupState(), 1);
    const june = advanceMonth(may, () => 0.6);
    expect(currentForecast(june)).toBeNull();
    expect(june.economicState.activeModifiers).toEqual([]);
    expect(june.logs.at(-1)?.message).toContain('発生せず');
    expect(currentForecast(advanceMonth(june, miss))?.due).toEqual({ year: 1, month: 9 });
  });

  it('業種の不況は発生した月に評価額を変え、6か月後には元に戻る', () => {
    const owns = giveProperty(createInitialState(2, {}, miss), '0', department);
    expect(buildHoldings(owns)[0].properties[0]).toMatchObject({
      value: 4000,
      news: { effects: [{ valueMultiplier: 0.7 }] },
    });
    const june = tick(owns, 2, drawFirst);
    expect(june.players[0].netWorth).toBe(
      INITIAL_CASH + 2800 + buildHoldings(june)[0].accruedIncome,
    );
    expect(buildHoldings(tick(june, 5))[0].propertyValue).toBe(2800);
    expect(buildHoldings(tick(june, 6))[0].propertyValue).toBe(4000);
  });

  it('同じイベントが駅で先に起きたらそこで確定し、判定・重複適用をしない', () => {
    const state = setupState();
    const event = currentForecast(state)!.event;
    const station = state.map.stations.find((s) => s.stationType === 'event')!;
    const atStation = updatePlayer(state, '0', (p) => ({ ...p, currentStationId: station.id }));
    const arrive = (s: GameState) => resolveStationArrival(s, '0', [event], [], drawFirst);
    const first = arrive(atStation);
    if (!first.ok) throw new Error(first.reason);
    expect(first.state.logs.at(-1)?.detail).toMatchObject({
      kind: 'economicEvent',
      forecastResult: 'early',
    });
    expect(currentForecast(first.state)).toBeNull();
    const repeated = arrive(first.state);
    if (!repeated.ok) throw new Error(repeated.reason);
    expect(repeated.state.economicState).toEqual(first.state.economicState);
    expect(repeated.state.logs.at(-1)?.message).toContain('追加の効果なし');
    const random = vi.fn(drawFirst);
    const june = tick(first.state, 2, random);
    expect(random).not.toHaveBeenCalled();
    expect(june.economicState.activeModifiers).toHaveLength(1);
    expect(june.logs.filter((l) => l.detail?.kind === 'economicEvent')).toHaveLength(1);
  });

  it('別の出来事は共存し、全件が発生中なら再抽選を見送る', () => {
    const state = setupState();
    const other = getGameScenario(state).economicEvents[1];
    const result = applyEconomicEvent(state, other);
    if (!result.ok) throw new Error(result.reason);
    expect(currentForecast(result.state)).toEqual(currentForecast(state));
    const june = tick(result.state, 2, drawFirst);
    expect(june.economicState.activeModifiers).toHaveLength(2);
    const draw = vi.fn(drawFirst);
    const july = advanceMonth(june, draw);
    expect(draw).not.toHaveBeenCalled();
    expect(currentForecast(july)).toBeNull();
    // 4月に始まった小売の効果は9月末まで。10月に候補へ戻る。
    const october = tick(july, 3);
    expect(currentForecast(october)?.event.id).toBe(other.id);
  });

  it('1月発表分を最終3月に判定し、最終月の収益を1回だけ入金する', () => {
    const start = giveProperty(createInitialState(2, { gameLengthYears: 1 }), '0', seafood);
    const december = tick(start, 8);
    const january = advanceMonth(december, drawFirst);
    expect(currentForecast(january)?.due).toEqual({ year: 1, month: 3 });
    const march = tick(january, 2, drawFirst);
    expect(march.currentMonth).toBe(3);
    expect(march.economicState.activeModifiers).toHaveLength(1);
    const draw = vi.fn(drawFirst);
    const end = advanceMonth(march, draw);
    expect(end.gameOver).toBe(true);
    expect(end.players[0].cash).toBe(INITIAL_CASH + Math.round((162 * 11 + 243) / 12));
    expect(draw).not.toHaveBeenCalled();
  });

  it('東京の通い箱不足は工業・物流だけに予兆が出て、外れれば何も変わらない', () => {
    const tokyo = createInitialState(2, { scenarioId: 'tokyo-subway' }, () => 5.5 / 8);
    expect(currentForecast(tokyo)?.event.forecastHeadline).toContain('箱');
    expect(currentForecast(tokyo)?.event.effects).toHaveLength(2);
    for (const property of tokyo.properties) {
      const news = forecastForProperty(tokyo, '江東区', property.category);
      expect(Boolean(news)).toBe(['industry', 'logistics'].includes(property.category));
    }
    const june = tick(tokyo, 2, miss);
    expect(june.economicState.activeModifiers).toEqual([]);
    expect(june.properties).toEqual(tokyo.properties);
  });
});
