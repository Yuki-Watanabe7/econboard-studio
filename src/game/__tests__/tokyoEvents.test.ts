import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DebugPanel } from '../../components/DebugPanel';
import { EconBoardGame } from '../game';
import { createInitialState, INITIAL_CASH } from '../initialState';
import { assessPropertyValue, calculatePropertyIncome } from '../rules/economy';
import { updatePlayer } from '../rules/helpers';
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
    const [effect] = event.effects;
    const yieldRate = effect.yieldMultiplier ?? 1;
    const valueRate = effect.valueMultiplier ?? 1;
    expect(yieldRate).toBeGreaterThanOrEqual(0.9);
    expect(yieldRate).toBeLessThanOrEqual(1.1);
    expect(valueRate).toBeGreaterThanOrEqual(0.95);
    expect(valueRate).toBeLessThanOrEqual(1.05);
    expect([yieldRate, valueRate]).not.toEqual([1, 1]);
    expect(event.durationMonths).toBeGreaterThanOrEqual(3);
    expect(event.durationMonths).toBeLessThanOrEqual(6);
    expect(state.economicState.activeModifiers).toMatchObject([
      { sourceEventId: event.id, expiresAfter: { year: 1, month: 4 + event.durationMonths! - 1 } },
    ]);
    let affected = 0;
    for (const p of state.properties) {
      const region = state.map.stations.find((s) => s.id === p.stationId)!.regionId;
      const matches = (effect.target.type === 'region' ? region : p.category) === effect.target.id;
      if (matches) affected++;
      expect(calculatePropertyIncome(p, region, state.economicState)).toBe(
        Math.round(p.price * p.baseYieldRate * (matches ? yieldRate : 1)),
      );
      expect(assessPropertyValue(p, region, state.economicState)).toBe(
        Math.round(p.price * (matches ? valueRate : 1)),
      );
    }
    expect(affected).toBeGreaterThan(0);
    expect(affected).toBeLessThan(state.properties.length);
  });

  it('7月の台東区の朝市は12月決算まで効き、翌年1月に終了する', () => {
    const ownsHostel = giveProperty(initial, '0', 'G16-hostel');
    let state = arrive({ ...ownsHostel, currentMonth: 7 }, 'event', 'tokyo-ev-morning-market');
    for (let i = 0; i < 5; i++) state = advanceMonth(state, () => 0.5);
    expect(state.currentMonth).toBe(12);
    expect(state.players[0].cash).toBe(INITIAL_CASH);
    state = advanceMonth(state, () => 0.5);
    expect(state.players[0].cash).toBe(INITIAL_CASH + 429); // 上野の宿の通常収益390G × 1.1
    expect(state.currentYear).toBe(2);
    expect(state.currentMonth).toBe(1);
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

  it.each([299, 300])('屋台の出店料で手持ちが%dGのときの支払いと破産', (cash) => {
    const owner = giveProperty(initial, '0', 'G16-hostel');
    const state = updatePlayer(owner, '0', (p) => ({ ...p, cash }));
    const after = arrive(state, 'cashEvent', 'tokyo-cash-stall-fee');
    const short = cash < 300;
    expect(after.players[0].cash).toBe(0);
    expect(after.players[0].status.bankrupt).toBe(short);
    expect(after.properties.find((p) => p.id === 'G16-hostel')?.ownerPlayerId).toBe(
      short ? null : '0',
    );
    expect(after.gameOver).toBe(short);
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
      const { reachableStationIds } = client.getState()!.G;
      const station = tokyo.map.stations.find(
        (s) => s.stationType === kind && reachableStationIds.includes(s.id),
      )!;
      expect(station).toBeDefined();
      client.moves.moveTo(station.id);
      const state = client.getState()!.G;
      expect(state.players[0].currentStationId).toBe(station.id);
      const pool = kind === 'event' ? tokyo.economicEvents : tokyo.cashEvents;
      const log = state.logs.find((l) => l.type === (kind === 'event' ? 'economy' : 'cashEvent'));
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
