import { describe, expect, it } from 'vitest';
import { declareBankruptcy } from '../rules/bankruptcy';
import { applyEconomicEvent, forecastIncomeTwelfths } from '../rules/economy';
import { updatePlayer, updateProperty } from '../rules/helpers';
import { buildHoldings, previewPurchaseSynergy } from '../rules/holdings';
import { buyProperty } from '../rules/property';
import { advanceMonth } from '../rules/settlement';
import {
  diffSynergies,
  evaluatePlayerSynergies,
  evaluateSynergies,
  INDUSTRY_GROUPS,
  MAX_SYNERGY_BONUS,
  synergyBonusAt,
} from '../rules/synergy';
import { acceptTradeOffer, createTradeOffer } from '../rules/trade';
import { getScenario, listScenarios } from '../scenarios';
import { sampleEvents } from '../sampleData';
import {
  PROPERTY_CATEGORIES,
  type EconomicEvent,
  type GameLogDetail,
  type GameState,
  type RuleResult,
} from '../types';
import { createInitialState } from '../initialState';
import { giveProperty, setupState } from './testUtils';

// ミッドタウン(midtown)の3駅: セントラル・マーケット通り・大学前
const BAKERY = 'prop-central-bakery'; // セントラル・飲食・1200G・12% → 144G
const DEPARTMENT = 'prop-central-department'; // セントラル・小売・4000G・10% → 400G
const HOTEL = 'prop-central-hotel'; // セントラル・観光・6000G・9% → 540G
const GREENGROCER = 'prop-market-greengrocer'; // マーケット通り・飲食・1000G・15% → 150G
const ARCADE = 'prop-market-arcade'; // マーケット通り・小売
const CAFETERIA = 'prop-university-cafeteria'; // 大学前・飲食・600G・15% → 90G
const BOOKSTORE = 'prop-university-bookstore'; // 大学前・小売
// ベイサイド(bayside)
const SEAFOOD = 'prop-harbor-seafood'; // ハーバー・飲食・900G・18% → 162G
const WAREHOUSE = 'prop-harbor-warehouse'; // ハーバー・物流・3000G・13% → 390G
const FERRY = 'prop-harbor-ferry-shop'; // ハーバー・小売・1300G・15% → 195G
// ハイランド(highland)
const MANJU = 'prop-hotspring-manju'; // 温泉・飲食・700G・17% → 119G

function unwrap(result: RuleResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function own(state: GameState, playerId: string, ...propertyIds: string[]): GameState {
  return propertyIds.reduce((s, id) => giveProperty(s, playerId, id), state);
}

function event(id: string, effects: EconomicEvent['effects'], durationMonths = 6): EconomicEvent {
  return { id, name: id, description: '', effects, durationMonths };
}

const midtownSlump = event('test-midtown-slump', [
  { target: { type: 'region', id: 'midtown' }, yieldMultiplier: 0.8 },
]);
const midtownBoom = event('test-midtown-boom', [
  { target: { type: 'region', id: 'midtown' }, yieldMultiplier: 1.2 },
]);
const retailSlump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!; // 小売の評価額 0.7倍

/** 予兆の判定を外れに固定して月を進める(価格改定は起きない月で使う) */
function nextMonth(state: GameState) {
  return advanceMonth(state, () => 0.99);
}

describe('商圏の相乗効果(同じ地域で物件がある駅の数)', () => {
  it('同じ駅に何件持っても1駅と数え、商圏は成立しない', () => {
    const state = own(setupState(), '0', BAKERY, DEPARTMENT, HOTEL);
    const [area] = evaluatePlayerSynergies(state, '0').areas;
    expect(area).toMatchObject({ id: 'midtown', count: 1, tierBonus: 0, bonus: 0 });
    expect(area.nextTier).toEqual({ count: 2, bonus: 0.1 });
    expect(area.propertyIds).toEqual([BAKERY, DEPARTMENT, HOTEL]);
  });

  it('2駅で +10%、3駅以上で +20%(段階の上限)', () => {
    let state = own(setupState(), '0', BAKERY, GREENGROCER);
    let s = evaluatePlayerSynergies(state, '0');
    expect(s.areas[0]).toMatchObject({
      count: 2,
      bonus: 0.1,
      stationIds: ['central', 'market-street'],
    });
    expect(s.bonusByProperty).toEqual({ [BAKERY]: 0.1, [GREENGROCER]: 0.1 });

    state = own(state, '0', CAFETERIA);
    s = evaluatePlayerSynergies(state, '0');
    expect(s.areas[0]).toMatchObject({ count: 3, bonus: 0.2, nextTier: null });
    // 年換算収益は相乗効果の分だけ増える(144 × 1.2、150 × 1.2、90 × 1.2)
    const [h] = buildHoldings(state);
    expect(h.annualIncome).toBe(173 + 180 + 108);
    expect(h.synergyIncome).toBe(173 + 180 + 108 - (144 + 150 + 90));
  });

  it('その地域で自分より多くの駅に物件を持つプレイヤーがいると不成立。同数なら双方に成立する', () => {
    let state = own(setupState(3), '0', BAKERY, GREENGROCER);
    state = own(state, '1', DEPARTMENT, ARCADE);
    let [p0, p1] = evaluateSynergies(state);
    expect(p0.areas[0]).toMatchObject({ bonus: 0.1, rival: null });
    expect(p1.areas[0]).toMatchObject({ bonus: 0.1, rival: null });
    expect(p0.areas[0].others).toEqual([{ playerId: '1', count: 2 }]);

    state = own(state, '1', BOOKSTORE);
    [p0, p1] = evaluateSynergies(state);
    expect(p0.areas[0]).toMatchObject({
      tierBonus: 0.1,
      bonus: 0,
      rival: { playerId: '1', count: 3 },
    });
    expect(p0.bonusByProperty[BAKERY]).toBe(0);
    expect(p1.areas[0]).toMatchObject({ bonus: 0.2, rival: null });
  });

  it('地域の物件駅の数と、未所有の物件が残る駅の数を示す', () => {
    let state = own(setupState(), '0', BAKERY, DEPARTMENT, HOTEL);
    state = own(state, '1', CAFETERIA, BOOKSTORE);
    const area = evaluatePlayerSynergies(state, '0').areas[0];
    // セントラルと大学前は埋まり、マーケット通りだけが空いている
    expect(area.stations).toEqual({ total: 3, open: 1 });
  });
});

describe('産業の相乗効果(同じ産業グループで持っている業種の数)', () => {
  it('どの業種もちょうど1つの産業グループに属する', () => {
    for (const category of PROPERTY_CATEGORIES) {
      expect(INDUSTRY_GROUPS.filter((g) => g.categories.includes(category))).toHaveLength(1);
    }
  });

  it('同じ業種だけでは成立せず、関連する2業種で +10%、3業種で +20%', () => {
    let state = own(setupState(), '0', BAKERY, SEAFOOD);
    expect(evaluatePlayerSynergies(state, '0').industries[0]).toMatchObject({
      id: 'town',
      count: 1,
      bonus: 0,
      categories: ['food'],
    });

    state = own(state, '0', HOTEL);
    expect(evaluatePlayerSynergies(state, '0').industries[0]).toMatchObject({
      count: 2,
      bonus: 0.1,
      categories: ['food', 'tourism'],
    });

    // エコノポリスに不動産はないため、テスト用に業種を書き換えて3業種目を作る
    state = updateProperty(state, ARCADE, (p) => ({ ...p, category: 'realEstate' }));
    state = own(state, '0', ARCADE);
    const s = evaluatePlayerSynergies(state, '0');
    expect(s.industries[0]).toMatchObject({ count: 3, bonus: 0.2, nextTier: null });
    expect(s.bonusByProperty[SEAFOOD]).toBe(0.2);
  });

  it('別のグループの業種は組み合わせにならない', () => {
    const state = own(setupState(), '0', BAKERY, WAREHOUSE);
    const s = evaluatePlayerSynergies(state, '0');
    expect(s.industries.map((i) => [i.id, i.bonus])).toEqual([
      ['supply', 0],
      ['town', 0],
    ]);
  });

  it('商圏と産業の加算は合計 +30% まで', () => {
    // ミッドタウン3駅(+20%)と、飲食・観光・不動産(+20%)
    let state = updateProperty(setupState(), ARCADE, (p) => ({ ...p, category: 'realEstate' }));
    state = own(state, '0', BAKERY, HOTEL, ARCADE, CAFETERIA);
    const s = evaluatePlayerSynergies(state, '0');
    expect(s.areas[0].bonus).toBe(0.2);
    expect(s.industries.find((i) => i.id === 'town')!.bonus).toBe(0.2);
    expect(s.bonusByProperty[BAKERY]).toBe(MAX_SYNERGY_BONUS);
  });
});

describe('経済イベントとの関係', () => {
  it('地域の不況(倍率が1未満)の間は商圏が止まり、好況では止まらない', () => {
    const state = own(setupState(), '0', BAKERY, GREENGROCER);
    const slumped = unwrap(applyEconomicEvent(state, midtownSlump));
    const area = evaluatePlayerSynergies(slumped, '0').areas[0];
    expect(area.tierBonus).toBe(0.1);
    expect(area.bonus).toBe(0);
    expect(area.suspendedBy.map((m) => m.sourceEventId)).toEqual(['test-midtown-slump']);
    // 不況の倍率と相乗効果の停止が重なる: 144 × 0.8
    expect(buildHoldings(slumped)[0].properties.find((a) => a.property.id === BAKERY)!.income).toBe(
      115,
    );

    const boomed = unwrap(applyEconomicEvent(state, midtownBoom));
    expect(evaluatePlayerSynergies(boomed, '0').areas[0].bonus).toBe(0.1);
    // 好況の倍率と相乗効果は掛け合わせる: 144 × 1.2 × 1.1
    expect(buildHoldings(boomed)[0].properties.find((a) => a.property.id === BAKERY)!.income).toBe(
      190,
    );
  });

  it('グループ内のいずれかの業種の不況(評価額の倍率でも)の間は、グループ全体の産業が止まる', () => {
    const state = own(setupState(), '0', WAREHOUSE, FERRY);
    expect(evaluatePlayerSynergies(state, '0').bonusByProperty[WAREHOUSE]).toBe(0.1);
    const slumped = unwrap(applyEconomicEvent(state, retailSlump));
    const s = evaluatePlayerSynergies(slumped, '0');
    // 小売の不況で、物流の倉庫の相乗効果も止まる
    expect(s.bonusByProperty[WAREHOUSE]).toBe(0);
    expect(s.industries[0].suspendedBy.map((m) => m.sourceEventId)).toEqual(['ev-retail-slump']);
  });

  it('3月末までの見込みは、不況が明けた月から相乗効果を戻して数える', () => {
    // 4月から2か月(4・5月)の不況。残り10か月は +10%
    const state = own(setupState(), '0', BAKERY, GREENGROCER);
    const slumped = unwrap(applyEconomicEvent(state, { ...midtownSlump, durationMonths: 2 }));
    const bakery = slumped.properties.find((p) => p.id === BAKERY)!;
    const basis = evaluatePlayerSynergies(slumped, '0').basisByProperty[BAKERY];
    expect(synergyBonusAt(basis, slumped.economicState.activeModifiers)).toBe(0);
    expect(forecastIncomeTwelfths(slumped, bakery, 'midtown', basis)).toBe(2 * 115 + 10 * 158);
  });
});

describe('月末の収益計上と所有者の変化', () => {
  it('月末の計上は、資産パネルの年換算収益(相乗効果込み)の1/12と一致する', () => {
    let state = own(setupState(3), '0', BAKERY, GREENGROCER, HOTEL);
    state = own(state, '1', WAREHOUSE, FERRY, SEAFOOD);
    state = unwrap(applyEconomicEvent(state, retailSlump));
    const holdings = buildHoldings(state);
    const next = nextMonth(state);
    for (const h of holdings) {
      const before = state.players.find((p) => p.id === h.playerId)!.accruedIncomeTwelfths;
      const after = next.players.find((p) => p.id === h.playerId)!.accruedIncomeTwelfths;
      expect(after - before).toBe(h.annualIncome);
    }
    expect(holdings[0].synergyIncome).toBeGreaterThan(0);
  });

  it('月内に物件を譲ると、月末の所有の組み合わせで相乗効果が決まる', () => {
    let state = own(setupState(), '0', BAKERY, GREENGROCER);
    state = own(state, '1', CAFETERIA);
    const offer = unwrap(
      createTradeOffer(state, {
        fromPlayerId: '0',
        toPlayerId: '1',
        offeredCash: 0,
        requestedCash: 500,
        offeredPropertyIds: [GREENGROCER],
        requestedPropertyIds: [],
      }),
    );
    const traded = unwrap(acceptTradeOffer(offer, offer.pendingTradeOffer!.id));
    // 売り手は1駅に戻り、買い手は2駅で +10%
    const [p0, p1] = evaluateSynergies(traded);
    expect(p0.areas[0].bonus).toBe(0);
    expect(p1.areas[0]).toMatchObject({ count: 2, bonus: 0.1 });
    const detail = traded.logs.at(-1)!.detail as Extract<GameLogDetail, { kind: 'synergy' }>;
    expect(detail.kind).toBe('synergy');
    expect(detail.changes).toEqual([
      { playerId: '0', kind: 'area', id: 'midtown', before: 0.1, after: 0, suspended: false },
      { playerId: '1', kind: 'area', id: 'midtown', before: 0, after: 0.1, suspended: false },
    ]);
    const next = nextMonth(traded);
    expect(next.players[0].accruedIncomeTwelfths).toBe(144);
    expect(next.players[1].accruedIncomeTwelfths).toBe(99 + 165);
  });

  it('購入で段階が変わると、購入のログの後に、競う相手の不成立も含めて記録する', () => {
    let state = own(setupState(3), '0', BAKERY, GREENGROCER);
    state = own(state, '1', DEPARTMENT, ARCADE);
    state = updatePlayer(state, '1', (p) => ({ ...p, currentStationId: 'university' }));
    state = { ...state, currentPlayerId: '1', turnStage: 'arrived' };
    const bought = unwrap(buyProperty(state, '1', BOOKSTORE));
    const [purchase, synergy] = bought.logs.slice(-2);
    expect(purchase.detail?.kind).toBe('propertyBought');
    expect(synergy.detail).toEqual({
      kind: 'synergy',
      changes: [
        { playerId: '0', kind: 'area', id: 'midtown', before: 0.1, after: 0, suspended: false },
        { playerId: '1', kind: 'area', id: 'midtown', before: 0.1, after: 0.2, suspended: false },
      ],
    });
    expect(synergy.message).toContain('不成立');
  });

  it('段階が変わらない購入では記録しない', () => {
    let state = updatePlayer(setupState(), '0', (p) => ({ ...p, currentStationId: 'central' }));
    state = { ...state, turnStage: 'arrived' };
    const bought = unwrap(buyProperty(state, '0', DEPARTMENT));
    expect(bought.logs.at(-1)!.detail?.kind).toBe('propertyBought');
  });

  it('破産で物件が手放されると、商圏を競っていた相手の相乗効果が成立する(破産者の変化は記録しない)', () => {
    let state = own(setupState(3), '0', BAKERY, GREENGROCER);
    state = own(state, '1', DEPARTMENT, ARCADE, BOOKSTORE);
    expect(evaluateSynergies(state)[0].areas[0].bonus).toBe(0);
    const result = unwrap(declareBankruptcy(state, '1'));
    expect(evaluateSynergies(result)[0].areas[0].bonus).toBe(0.1);
    const synergyLog = result.logs.find((l) => l.detail?.kind === 'synergy')!;
    expect(synergyLog.detail).toEqual({
      kind: 'synergy',
      changes: [
        { playerId: '0', kind: 'area', id: 'midtown', before: 0, after: 0.1, suspended: false },
      ],
    });
  });

  it('不況中の変化は「停止中」として記録する', () => {
    let state = own(setupState(), '0', BAKERY);
    state = unwrap(applyEconomicEvent(state, midtownSlump));
    const after = own(state, '0', GREENGROCER);
    expect(diffSynergies(state, after)).toEqual([
      { playerId: '0', kind: 'area', id: 'midtown', before: 0, after: 0.1, suspended: true },
    ]);
  });
});

describe('購入前の見込み(previewPurchaseSynergy)', () => {
  it('買った場合の段階の変化と、保有物件への波及を含む年換算収益の増加を示す', () => {
    const state = own(setupState(), '0', BAKERY, GREENGROCER);
    const preview = previewPurchaseSynergy(state, '0', CAFETERIA)!;
    expect(preview.bonus).toBe(0.2);
    expect(preview.area).toMatchObject({ count: 3, bonus: 0.2 });
    expect(preview.changes).toEqual([
      { playerId: '0', kind: 'area', id: 'midtown', before: 0.1, after: 0.2, suspended: false },
    ]);
    // 158 + 165 → 173 + 180 + 108
    expect(preview.incomeGain).toBe(173 + 180 + 108 - (158 + 165));
    expect(preview.synergyGain).toBe(
      173 + 180 + 108 - (144 + 150 + 90) - (158 + 165 - (144 + 150)),
    );
    expect(preview.forecast).toBe(108);
    expect(preview.rivalIncomeChanges).toEqual([]);
    // 状態は変えない
    expect(state.properties.find((p) => p.id === CAFETERIA)!.ownerPlayerId).toBeNull();
  });

  it('買うと商圏で相手の駅の数を上回るときは、相手の不成立と収益の減少も示す', () => {
    let state = own(setupState(3), '0', BAKERY, GREENGROCER);
    state = own(state, '1', DEPARTMENT, ARCADE);
    const preview = previewPurchaseSynergy(state, '1', BOOKSTORE)!;
    expect(preview.rivalChanges).toEqual([
      { playerId: '0', kind: 'area', id: 'midtown', before: 0.1, after: 0, suspended: false },
    ]);
    expect(preview.rivalIncomeChanges).toEqual([
      { playerId: '0', amount: 144 + 150 - (158 + 165) },
    ]);
  });

  it('所有済みの物件は見込みを作らない', () => {
    const state = own(setupState(), '1', CAFETERIA);
    expect(previewPurchaseSynergy(state, '0', CAFETERIA)).toBeNull();
  });
});

describe('集中と分散の合理性', () => {
  // 同じ投資額(2,800G)で、ミッドタウンの3駅に集中するか、3地域に分散するか。
  // 同じ物件は持てないため、分散側の中央ベーカリーはテスト用の複製を使う
  const concentrated = [BAKERY, GREENGROCER, CAFETERIA];
  const diversified = ['bakery-copy', SEAFOOD, MANJU];

  function incomes(state: GameState) {
    const [a, b] = buildHoldings(state);
    return { concentrated: a.annualIncome, diversified: b.annualIncome };
  }

  it('平常時は集中投資が相乗効果で上回り、集中した地域の不況では分散投資が上回る', () => {
    let state = createInitialState(2, { startingItemIds: [] });
    state = own(state, '0', ...concentrated);
    state = {
      ...state,
      properties: [
        ...state.properties,
        {
          ...state.properties.find((p) => p.id === BAKERY)!,
          id: 'bakery-copy',
          ownerPlayerId: null,
        },
      ],
    };
    state = own(state, '1', ...diversified);
    const price = (ids: string[]) =>
      ids.reduce((sum, id) => sum + state.properties.find((p) => p.id === id)!.price, 0);
    expect(price(concentrated)).toBe(price(diversified));

    // 平常時: 集中 (144 + 150 + 90) × 1.2 / 分散 144 + 162 + 119(相乗効果なし)
    expect(incomes(state)).toEqual({ concentrated: 173 + 180 + 108, diversified: 144 + 162 + 119 });
    // ミッドタウンの不況: 集中側はすべての物件が倍率を受け、相乗効果も止まる
    const slumped = unwrap(applyEconomicEvent(state, midtownSlump));
    expect(incomes(slumped)).toEqual({
      concentrated: 115 + 120 + 72,
      diversified: 115 + 162 + 119,
    });
  });
});

describe('シナリオのデータとの整合', () => {
  it.each(listScenarios().map((s) => s.id))(
    '%s: 3駅以上の物件駅を持つ地域があり、商圏の最上段に届く',
    (scenarioId) => {
      const scenario = getScenario(scenarioId);
      const counts = scenario.map.regions.map(
        (r) =>
          scenario.map.stations.filter((s) => s.regionId === r.id && s.propertyIds.length > 0)
            .length,
      );
      expect(Math.max(...counts)).toBeGreaterThanOrEqual(3);
    },
  );

  it('東京: 統合した駅群(1マス)の物件をすべて持っても、商圏の駅の数は1', () => {
    const scenario = getScenario('tokyo-subway');
    const members = new Map<string, number>();
    for (const s of scenario.geography!.stations) {
      members.set(s.gameStationId, (members.get(s.gameStationId) ?? 0) + 1);
    }
    const merged = scenario.map.stations.find(
      (s) => (members.get(s.id) ?? 0) > 1 && s.propertyIds.length > 1,
    )!;
    expect(merged).toBeDefined();
    let state = createInitialState(2, { scenarioId: 'tokyo-subway', startingItemIds: [] });
    state = own(state, '0', ...merged.propertyIds);
    const area = evaluatePlayerSynergies(state, '0').areas[0];
    expect(area).toMatchObject({ id: merged.regionId, count: 1, stationIds: [merged.id] });
  });
});
