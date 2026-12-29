import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DebugPanel } from '../../components/DebugPanel';
import { EconBoardGame } from '../game';
import { createInitialState, INITIAL_CASH } from '../initialState';
import { assessPropertyValue, calculatePropertyIncome } from '../rules/economy';
import { updatePlayer } from '../rules/helpers';
import { buildHoldings } from '../rules/holdings';
import { sellProperties } from '../rules/sales';
import { advanceMonth } from '../rules/settlement';
import { resolveStationArrival } from '../rules/stationEffects';
import { getScenario } from '../scenarios';
import type { GameState } from '../types';
import { giveProperty } from './testUtils';

const tokyo = getScenario('tokyo-subway');
const initial = createInitialState(2, { scenarioId: tokyo.id });

// 実マップの該当駅に止まり、抽選の乱数だけ固定する。
function arrive(state: GameState, kind: 'event' | 'cashEvent', eventId: string) {
  const station = tokyo.map.stations.find((s) => s.stationType === kind)!;
  const events = kind === 'event' ? tokyo.economicEvents : tokyo.cashEvents;
  const index = events.findIndex((event) => event.id === eventId);
  expect(index).toBeGreaterThanOrEqual(0);
  const atStation = updatePlayer(state, '0', (p) => ({ ...p, currentStationId: station.id }));
  const result = resolveStationArrival(
    atStation,
    '0',
    tokyo.economicEvents,
    tokyo.cashEvents,
    () => (index + 0.5) / events.length,
  );
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('東京地下鉄のイベント', () => {
  it.each(tokyo.economicEvents)('$name の対象物件だけに期限付きの倍率が掛かる', (event) => {
    const state = arrive(initial, 'event', event.id);
    expect(state.logs.at(-1)?.message).toContain(event.name);
    expect(state.logs.at(-1)?.message).toContain('架空');
    for (const effect of event.effects) {
      const yieldRate = effect.yieldMultiplier ?? 1;
      const valueRate = effect.valueMultiplier ?? 1;
      expect(yieldRate).toBeGreaterThanOrEqual(0.9);
      expect(yieldRate).toBeLessThanOrEqual(1.1);
      expect(valueRate).toBeGreaterThanOrEqual(0.95);
      expect(valueRate).toBeLessThanOrEqual(1.05);
      expect([yieldRate, valueRate]).not.toEqual([1, 1]);
    }
    expect(event.durationMonths).toBeGreaterThanOrEqual(3);
    expect(event.durationMonths).toBeLessThanOrEqual(6);
    expect(state.economicState.activeModifiers).toMatchObject(
      event.effects.map(({ target }) => ({
        sourceEventId: event.id,
        target,
        expiresAfter: { year: 1, month: 4 + event.durationMonths! - 1 },
      })),
    );
    let affected = 0;
    for (const p of state.properties) {
      const region = state.map.stations.find((s) => s.id === p.stationId)!.regionId;
      const effect = event.effects.find(
        ({ target }) => (target.type === 'region' ? region : p.category) === target.id,
      );
      if (effect) affected++;
      expect(calculatePropertyIncome(p, region, state.economicState)).toBe(
        Math.round(p.price * p.baseYieldRate * (effect?.yieldMultiplier ?? 1)),
      );
      expect(assessPropertyValue(p, region, state.economicState)).toBe(
        Math.round(p.price * (effect?.valueMultiplier ?? 1)),
      );
    }
    expect(affected).toBeGreaterThan(0);
    expect(affected).toBeLessThan(state.properties.length);
  });

  it('小売の出店見送りは銀座の店に効き、売り場を貸すビルには効かない', () => {
    const state = arrive(initial, 'event', 'tokyo-ev-shopfronts');
    const shop = state.properties.find((p) => p.stationId === 'G09' && p.category === 'retail')!;
    const building = state.properties.find(
      (p) => p.stationId === 'G09' && p.category === 'realEstate',
    )!;
    expect(assessPropertyValue(shop, '中央区', state.economicState)).toBe(
      Math.round(shop.price * 0.95),
    );
    expect(assessPropertyValue(building, '中央区', state.economicState)).toBe(building.price);
  });

  it('通い箱の不足は、工業と物流の収益をそれぞれ1回だけ減らす', () => {
    const state = arrive(initial, 'event', 'tokyo-ev-crate-shortage');
    for (const id of ['Y23-robot', 'Y24-logistics']) {
      const property = state.properties.find((p) => p.id === id)!;
      expect(calculatePropertyIncome(property, '江東区', state.economicState)).toBe(
        Math.round(property.price * property.baseYieldRate * 0.9),
      );
    }
  });

  // 駅で起きた効果だけを追うため、後続の予兆は判定で外す。3月末の価格改定は従来の中立値。
  function advanceWithoutNews(state: GameState) {
    return advanceMonth(state, () => (state.currentMonth === 3 ? 0.5 : 0.99));
  }

  it('4月の朝市が9月末に終わっても、最初の6ヶ月の収益が予想と入金に残る', () => {
    const owns = giveProperty(initial, '0', 'G16-hostel');
    let state = arrive(owns, 'event', 'tokyo-ev-morning-market');
    // 429G × 6/12 + 390G × 6/12
    expect(buildHoldings(state)[0].expectedPayout).toBe(410);
    for (let i = 0; i < 6; i++) state = advanceWithoutNews(state);
    expect(state.economicState.activeModifiers).toHaveLength(0);
    expect(buildHoldings(state)[0]).toMatchObject({ accruedIncome: 215, expectedPayout: 410 });
    for (let i = 0; i < 6; i++) state = advanceWithoutNews(state);
    expect(state.players[0].cash).toBe(INITIAL_CASH + 410);
  });

  it('10月の台東区の朝市は1月をまたいで3月決算まで効き、次の4月に終了する', () => {
    const ownsHostel = giveProperty(initial, '0', 'G16-hostel');
    let state = arrive({ ...ownsHostel, currentMonth: 10 }, 'event', 'tokyo-ev-morning-market');
    for (let i = 0; i < 5; i++) state = advanceWithoutNews(state);
    expect(state.currentMonth).toBe(3);
    expect(state.currentYear).toBe(1);
    expect(buildHoldings(state)[0].expectedPayout).toBe(215);
    expect(state.players[0].cash).toBe(INITIAL_CASH);
    state = advanceWithoutNews(state);
    expect(state.players[0].cash).toBe(INITIAL_CASH + 215); // 上野の宿の年換算390G × 1.1 × 6/12
    expect(state.currentYear).toBe(2);
    expect(state.currentMonth).toBe(4);
    expect(state.economicState.activeModifiers).toHaveLength(0);
  });

  it.each([
    ['tokyo-cash-walk-map', 600, 0],
    ['tokyo-cash-stall-fee', -300, 0],
    ['tokyo-cash-signs', -160, 0],
    ['tokyo-cash-map-dues', -135, 0],
    ['tokyo-cash-cart-grant', 0, 700],
  ] as const)('%s の支払額・受取人が正しい', (id, change, otherChange) => {
    // 現金1万Gと上野の宿3000G、浅草のせんべい店500G。現金が少ないのは到着者の相手。
    const owner = giveProperty(giveProperty(initial, '0', 'G16-hostel'), '0', 'G19-senbei');
    const state = updatePlayer(owner, '1', (p) => ({ ...p, cash: 800 }));
    const after = arrive(state, 'cashEvent', id);
    expect(after.players.map((p) => p.cash)).toEqual([INITIAL_CASH + change, 800 + otherChange]);
    expect(after.logs.find((l) => l.type === 'cashEvent')?.message).toContain('架空');
    expect(after.gameOver).toBe(false);
  });

  it.each([299, 300])('屋台の出店料に手持ち%dGで、1G不足なら緊急売却して支払う', (cash) => {
    const owner = giveProperty(initial, '0', 'G16-hostel');
    const state = updatePlayer(owner, '0', (p) => ({ ...p, cash }));
    const after = arrive(state, 'cashEvent', 'tokyo-cash-stall-fee');
    if (cash === 300) {
      expect(after.pendingPayment).toBeNull();
      expect(after.players[0].cash).toBe(0);
      expect(after.players[0].ownedPropertyIds).toEqual(['G16-hostel']);
    } else {
      expect(after.pendingPayment?.amount).toBe(300);
      expect(after.players[0].cash).toBe(299);
      const paid = sellProperties(after, '0', ['G16-hostel'], after.pendingPayment!.id);
      if (!paid.ok) throw new Error(paid.reason);
      expect(paid.state.pendingPayment).toBeNull();
      expect(paid.state.players[0].cash).toBe(2099);
      expect(paid.state.players[0].ownedPropertyIds).toEqual([]);
      expect(paid.state.properties.find((p) => p.id === 'G16-hostel')?.ownerPlayerId).toBeNull();
      expect(paid.state.gameOver).toBe(false);
    }
  });

  it.each(['event', 'cashEvent'] as const)(
    '通常の移動で %s 駅に着くと東京の出来事を記録する',
    (kind) => {
      const client = Client<GameState>({
        game: {
          ...EconBoardGame,
          seed: 'tokyo-events',
          setup: (ctx) => EconBoardGame.setup!(ctx, { scenarioId: tokyo.id }),
        },
        numPlayers: 2,
      });
      client.moves.rollAndMove();
      const { reachableStationIds, logs } = client.getState()!.G;
      const station = tokyo.map.stations.find(
        (s) => s.stationType === kind && reachableStationIds.includes(s.id),
      )!;
      expect(station).toBeDefined();
      client.moves.moveTo(station.id);
      const state = client.getState()!.G;
      expect(state.players[0].currentStationId).toBe(station.id);
      const pool = kind === 'event' ? tokyo.economicEvents : tokyo.cashEvents;
      const log = state.logs
        .slice(logs.length)
        .find((l) => l.type === (kind === 'event' ? 'economy' : 'cashEvent'));
      expect(pool.some((e) => log?.message.includes(e.name))).toBe(true);
    },
  );

  it.each([
    ['tokyo-subway', 'econopolis'],
    ['econopolis', 'tokyo-subway'],
  ])('%s の開発用パネルでは他方のイベントを選べない', (scenarioId, otherId) => {
    const panel = renderToStaticMarkup(
      createElement(DebugPanel, {
        G: createInitialState(2, { scenarioId }),
        onTriggerEvent: vi.fn(),
        onTriggerCashEvent: vi.fn(),
        onForceBankruptcy: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    const own = getScenario(scenarioId);
    const other = getScenario(otherId);
    for (const e of [...own.economicEvents, ...own.cashEvents]) expect(panel).toContain(e.name);
    for (const e of [...other.economicEvents, ...other.cashEvents])
      expect(panel).not.toContain(e.name);
  });
});
