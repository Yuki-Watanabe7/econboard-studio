import { describe, expect, it } from 'vitest';
import {
  addMonths,
  applyEconomicEvent,
  assessPropertyValue,
  calculatePropertyIncome,
  compareYearMonth,
  recalculateAllNetWorth,
} from '../rules/economy';
import { sampleEvents } from '../sampleData';
import { giveProperty, setupState } from './testUtils';

describe('addMonths / compareYearMonth', () => {
  it('12月から1月は同じ年度で、3月から4月で次の年度になる', () => {
    expect(addMonths({ year: 1, month: 4 }, 11)).toEqual({ year: 1, month: 3 });
    expect(addMonths({ year: 1, month: 12 }, 1)).toEqual({ year: 1, month: 1 });
    expect(addMonths({ year: 1, month: 3 }, 1)).toEqual({ year: 2, month: 4 });
    expect(addMonths({ year: 2, month: 4 }, -1)).toEqual({ year: 1, month: 3 });
  });

  it('年月を比較できる', () => {
    expect(compareYearMonth({ year: 1, month: 4 }, { year: 1, month: 4 })).toBe(0);
    expect(compareYearMonth({ year: 1, month: 12 }, { year: 1, month: 1 })).toBeLessThan(0);
    expect(compareYearMonth({ year: 1, month: 3 }, { year: 2, month: 4 })).toBeLessThan(0);
    expect(compareYearMonth({ year: 2, month: 4 }, { year: 2, month: 3 })).toBeLessThan(0);
  });
});

describe('applyEconomicEvent', () => {
  it('イベントの効果が active modifier として追加される', () => {
    const state = setupState(); // 1年目4月
    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!; // 12ヶ月継続
    const result = applyEconomicEvent(state, boom);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const modifier = result.state.economicState.activeModifiers[0];
    expect(modifier.sourceEventId).toBe('ev-bayside-boom');
    expect(modifier.target).toEqual({ type: 'region', id: 'bayside' });
    expect(modifier.yieldMultiplier).toBe(1.5);
    expect(modifier.valueMultiplier).toBe(1); // 未指定は 1.0
    // 4月適用 + 12ヶ月継続 → 1年目の3月まで有効
    expect(modifier.expiresAfter).toEqual({ year: 1, month: 3 });
  });

  it('地域好況イベントは対象地域の物件収益率を上げる', () => {
    const state = setupState();
    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!;
    const result = applyEconomicEvent(state, boom);
    if (!result.ok) throw new Error('unreachable');

    const seafood = state.properties.find((p) => p.id === 'prop-harbor-seafood')!; // ベイサイド
    const bakery = state.properties.find((p) => p.id === 'prop-central-bakery')!; // ミッドタウン

    // ベイサイドの物件: 900 × 0.18 × 1.5 = 243
    expect(calculatePropertyIncome(seafood, 'bayside', result.state.economicState)).toBe(243);
    // 対象外地域の物件は変化なし: 1200 × 0.12 = 144
    expect(calculatePropertyIncome(bakery, 'midtown', result.state.economicState)).toBe(144);
  });

  it('カテゴリ不況イベントは対象カテゴリの評価額を下げる', () => {
    const state = setupState();
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!;
    const result = applyEconomicEvent(state, slump);
    if (!result.ok) throw new Error('unreachable');

    const department = state.properties.find((p) => p.id === 'prop-central-department')!; // retail
    const bakery = state.properties.find((p) => p.id === 'prop-central-bakery')!; // food

    // retail: 4000 × 0.7 = 2800
    expect(assessPropertyValue(department, 'midtown', result.state.economicState)).toBe(2800);
    // 対象外カテゴリは変化なし
    expect(assessPropertyValue(bakery, 'midtown', result.state.economicState)).toBe(1200);
  });

  it('評価額の倍率はすぐ総資産に効き、対象の物件を持つプレイヤーごとの影響をログに添える', () => {
    // プレイヤー1: 小売(4000G)と飲食(1200G)、プレイヤー2: 飲食のみ
    let state = giveProperty(setupState(), '0', 'prop-central-department');
    state = giveProperty(state, '0', 'prop-central-bakery');
    state = recalculateAllNetWorth(giveProperty(state, '1', 'prop-riverside-cafe'));
    const before = state.players.map((p) => p.netWorth);
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!;
    const result = applyEconomicEvent(state, slump);
    if (!result.ok) throw new Error(result.reason);

    const after = result.state.players;
    // 小売 4000G × 0.7 = 2800G → 総資産が 1200G 下がる。対象外のプレイヤーは変わらない
    expect(after[0].netWorth).toBe(state.players[0].cash + 2800 + 1200);
    expect(after[1].netWorth).toBe(before[1]);
    expect(result.state.logs.at(-1)?.detail).toEqual({
      kind: 'economicEvent',
      eventId: 'ev-retail-slump',
      expiresAfter: { year: 1, month: 9 },
      impacts: [{ playerId: '0', propertyCount: 1, netWorthChange: -1200 }],
    });
  });

  it('収益率だけの効果は総資産を変えず、対象物件数と収益率の方向を記録する', () => {
    const state = recalculateAllNetWorth(giveProperty(setupState(), '1', 'prop-harbor-warehouse'));
    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!;
    const result = applyEconomicEvent(state, boom);
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.players.map((p) => p.netWorth)).toEqual(
      state.players.map((p) => p.netWorth),
    );
    const detail = result.state.logs.at(-1)?.detail;
    expect(detail?.kind === 'economicEvent' && detail.impacts).toEqual([
      { playerId: '1', propertyCount: 1, netWorthChange: 0, yieldTrend: 'up' },
    ]);
  });
});
