import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { giveProperty, setupState } from '../../game/__tests__/testUtils';
import { applyEconomicEvent } from '../../game/rules/economy';
import { updatePlayer } from '../../game/rules/helpers';
import { buildHoldings, previewPurchaseSynergy } from '../../game/rules/holdings';
import { buildArrivalPreview } from '../../game/rules/preview';
import { buyProperty } from '../../game/rules/property';
import { evaluatePlayerSynergies, evaluateSynergies } from '../../game/rules/synergy';
import { getPropertyActions } from '../../game/rules/turnActions';
import { sampleCashEvents, sampleEvents, sampleItems } from '../../game/sampleData';
import type { EconomicEvent, GameState, RuleResult } from '../../game/types';
import { HoldingsPanel } from '../assets/HoldingsPanel';
import {
  describeSynergy,
  describeSynergyChange,
  formatBonus,
  summarizePurchaseSynergy,
  tierText,
} from '../assets/synergy';
import { PropertyList } from '../PropertyList';
import { buildResultRows, diffBalances, newLogs } from '../results/results';

const BAKERY = 'prop-central-bakery'; // セントラル・飲食 144G
const DEPARTMENT = 'prop-central-department'; // セントラル・小売
const HOTEL = 'prop-central-hotel'; // セントラル・観光
const GREENGROCER = 'prop-market-greengrocer'; // マーケット通り・飲食 150G
const ARCADE = 'prop-market-arcade'; // マーケット通り・小売
const CAFETERIA = 'prop-university-cafeteria'; // 大学前・飲食
const BOOKSTORE = 'prop-university-bookstore'; // 大学前・小売

function ok(result: RuleResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function own(state: GameState, playerId: string, ...ids: string[]): GameState {
  return ids.reduce((s, id) => giveProperty(s, playerId, id), state);
}

const midtownSlump: EconomicEvent = {
  id: 'test-midtown-slump',
  name: 'ミッドタウン不況',
  description: '',
  effects: [{ target: { type: 'region', id: 'midtown' }, yieldMultiplier: 0.8 }],
  durationMonths: 3,
};

describe('相乗効果の言い表し(components/assets/synergy.ts)', () => {
  it('成立・未成立・不成立・停止中を、次の段階・競う相手・空き駅と一緒に言葉にする', () => {
    let G = own(setupState(3), '0', BAKERY, GREENGROCER, HOTEL);
    G = own(G, '2', DEPARTMENT);
    const s = evaluatePlayerSynergies(G, '0');
    const area = describeSynergy(G, s.areas[0], sampleEvents);
    expect(area).toMatchObject({
      kindLabel: '商圏',
      name: 'ミッドタウン',
      countText: '2駅',
      members: 'セントラル・マーケット通り',
      state: 'active',
      statusText: '+10%',
      nextText: 'あと1駅で +20%',
      propertyCount: 3,
      // セントラルの3件はすべて持ち主がいるため、空きはマーケット通りと大学前
      competition: 'プレイヤー3 1駅 / 空き 2/3駅',
    });
    const industry = describeSynergy(G, s.industries[0], sampleEvents);
    expect(industry).toMatchObject({
      kindLabel: '産業',
      name: 'まちのにぎわい',
      countText: '飲食・観光',
      members: '飲食・観光 / 未保有: 不動産',
      state: 'active',
    });

    const pending = describeSynergy(G, evaluatePlayerSynergies(G, '2').areas[0], sampleEvents);
    expect(pending).toMatchObject({
      state: 'pending',
      statusText: 'あと1駅で +10%',
      nextText: null,
    });

    const blocked = own(G, '2', ARCADE, BOOKSTORE);
    expect(
      describeSynergy(blocked, evaluatePlayerSynergies(blocked, '0').areas[0], sampleEvents),
    ).toMatchObject({ state: 'blocked', statusText: 'プレイヤー3が3駅で上回り不成立' });

    const slumped = ok(applyEconomicEvent(G, midtownSlump));
    expect(
      describeSynergy(slumped, evaluatePlayerSynergies(slumped, '0').areas[0], [midtownSlump]),
    ).toMatchObject({ state: 'suspended', statusText: 'ミッドタウン不況で停止中' });
  });

  it('段階の変化と、段階の表を言葉にする', () => {
    const G = setupState();
    const change = { playerId: '0', kind: 'area' as const, id: 'midtown', suspended: false };
    expect(describeSynergyChange(G, { ...change, before: 0, after: 0.1 })).toEqual({
      text: 'プレイヤー1の商圏「ミッドタウン」成立 +10%',
      trend: 'up',
    });
    expect(describeSynergyChange(G, { ...change, before: 0.1, after: 0.2 }, false).text).toBe(
      '商圏「ミッドタウン」+10% → +20%',
    );
    expect(describeSynergyChange(G, { ...change, before: 0.1, after: 0 })).toEqual({
      text: 'プレイヤー1の商圏「ミッドタウン」不成立',
      trend: 'down',
    });
    expect(
      describeSynergyChange(G, { ...change, before: 0, after: 0.1, suspended: true }).text,
    ).toContain('(不況で停止中)');
    expect(formatBonus(0.2)).toBe('+20%');
    expect(tierText('area')).toBe('2駅 +10% / 3駅以上 +20%');
    expect(tierText('industry')).toBe('2業種 +10% / 3業種 +20%');
  });

  it('購入した場合のまとめに、競う相手の不成立と年換算収益の減少を添える', () => {
    let G = own(setupState(3), '0', BAKERY, GREENGROCER);
    G = own(G, '1', DEPARTMENT, ARCADE);
    const summary = summarizePurchaseSynergy(
      G,
      previewPurchaseSynergy(G, '1', BOOKSTORE)!,
      sampleEvents,
    );
    expect(summary.bonusText).toBe('+20%');
    expect(summary.changes).toEqual([{ text: '商圏「ミッドタウン」+10% → +20%', trend: 'up' }]);
    expect(summary.rivals).toEqual([
      { text: 'プレイヤー1の商圏「ミッドタウン」不成立(年 −29G)', trend: 'down' },
    ]);
  });
});

describe('購入カード・資産パネル・移動先の候補', () => {
  it('購入カードに、買った場合の商圏・産業・段階の変化・保有物件への波及を出す', () => {
    let G = own(setupState(), '0', GREENGROCER, CAFETERIA);
    G = updatePlayer(G, '0', (p) => ({ ...p, currentStationId: 'central' }));
    G = own({ ...G, turnStage: 'arrived' }, '1', HOTEL);
    const html = renderToStaticMarkup(
      createElement(PropertyList, {
        G,
        currentPlayerId: '0',
        actions: getPropertyActions(G),
        economicEvents: sampleEvents,
        onBuy: vi.fn(),
      }),
    );
    // 未所有の2件(ベーカリー・デパート)にだけ出す
    expect(html.match(/相乗効果\(購入した場合\)/g)).toHaveLength(2);
    expect(html).toContain('この物件 +20%');
    expect(html).toContain('商圏「ミッドタウン」+10% → +20%');
    expect(html).toContain('ミッドタウン<span class="figure-note">3駅</span>');
    // ベーカリー: 自分の物件 150 + 90 を 1.1 → 1.2 倍、ベーカリー 144 × 1.2
    const bakery = 173;
    expect(html).toContain(`保有物件の年換算収益 +${bakery + 180 + 108 - (165 + 99)}G`);
    expect(html).toContain('相乗効果のしくみ');
    expect(html).toContain('ものづくりと流通: 工業・物流・小売');
  });

  it('資産パネルに、相乗効果の成立状況と年換算収益への寄与、物件ごとの加算を出す', () => {
    let G = own(setupState(3), '0', BAKERY, GREENGROCER, DEPARTMENT);
    G = own(G, '1', CAFETERIA, BOOKSTORE, ARCADE);
    const holdings = buildHoldings(G);
    const html = renderToStaticMarkup(
      createElement(HoldingsPanel, {
        G,
        holdings,
        currentPlayerId: '0',
        selectedPlayerId: '0',
        onSelectPlayer: vi.fn(),
        onShowStation: vi.fn(),
        economicEvents: sampleEvents,
      }),
    );
    // 2駅どうしで同数なので双方に成立。産業は飲食・小売が別グループのため未成立
    expect(holdings[0].synergyIncome).toBe(holdings[0].annualIncome - (144 + 150 + 400));
    expect(html).toContain(`年換算収益 +${holdings[0].synergyIncome}G`);
    expect(html).toContain('synergy-row--active');
    expect(html).toContain('プレイヤー2 2駅 / 空き 1/3駅');
    expect(html).toContain('あと少しで成立');
    expect(html).toContain('産業「まちのにぎわい」飲食(あと1業種で +10%)');
    expect(html.match(/class="synergy-chip"/g)).toHaveLength(3);
  });

  it('移動先の候補で、買うと相乗効果がつく物件を示す', () => {
    const G = own(setupState(), '0', GREENGROCER);
    const preview = buildArrivalPreview(G, '0', 'central')!;
    const bakery = preview.properties.find((p) => p.property.id === BAKERY)!;
    expect(bakery.synergyBonus).toBe(0.1);
    // ベーカリー 144 × 0.1 と、青果市場 150 × 0.1
    expect(bakery.synergyGain).toBe(14 + 15);
    expect(bakery.income).toBe(144);
    const other = buildArrivalPreview(own(G, '1', BAKERY), '0', 'central')!;
    expect(other.properties.find((p) => p.property.id === BAKERY)!.synergyBonus).toBe(0);
  });
});

describe('結果の帯', () => {
  it('購入の行に、段階の変わった相乗効果(競う相手の不成立を含む)を札で添える', () => {
    let G = own(setupState(3), '0', BAKERY, GREENGROCER);
    G = own(G, '1', DEPARTMENT, ARCADE);
    G = updatePlayer(G, '1', (p) => ({ ...p, currentStationId: 'university' }));
    G = { ...G, currentPlayerId: '1', turnStage: 'arrived' };
    const after = ok(buyProperty(G, '1', BOOKSTORE));
    const context = {
      items: sampleItems,
      economicEvents: sampleEvents,
      cashEvents: sampleCashEvents,
    };
    const logs = newLogs(G, after);
    const changes = diffBalances(G, after);
    const rows = buildResultRows(after, logs, context, changes);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('propertyBought');
    expect(rows[0].milestone).toBe('expansion');
    expect(rows[0].metrics).toEqual(['保有 +1件', '総資産 0G']);
    expect(rows[0].amounts[0].amount).toBe(after.players[1].cash - G.players[1].cash);
    // 他人だけの上昇、購入者の加算が停止中のときは購入者を祝わない。
    for (const playerId of ['0', '1']) {
      const partial = logs.map((log) => {
        const detail = log.detail;
        if (detail?.kind !== 'synergy') return log;
        const changes = detail.changes.map((c) => ({
          ...c,
          playerId,
          suspended: playerId === '1',
        }));
        return { ...log, detail: { ...detail, changes } };
      });
      const [purchase] = buildResultRows(after, partial, context, changes);
      expect(purchase.milestone).toBeUndefined();
    }
    expect(rows[0].tags).toEqual([
      { text: 'プレイヤー1の商圏「ミッドタウン」不成立', trend: 'down' },
      { text: 'プレイヤー2の商圏「ミッドタウン」+10% → +20%', trend: 'up' },
    ]);
    expect(evaluateSynergies(after)[1].areas[0].bonus).toBe(0.2);
  });
});
