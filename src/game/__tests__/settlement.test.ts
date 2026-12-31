import { describe, expect, it } from 'vitest';
import {
  advanceMonth,
  buildFinalRanking,
  calculateNetWorth,
  settleMonth,
  settleYear,
} from '../rules/settlement';
import { accruedIncome, applyEconomicEvent, calculatePropertyIncome } from '../rules/economy';
import { acceptTradeOffer, createTradeOffer } from '../rules/trade';
import { declareBankruptcy, chargePlayer } from '../rules/bankruptcy';
import { buyProperty } from '../rules/property';
import { updatePlayer } from '../rules/helpers';
import { buildHoldings } from '../rules/holdings';
import type { GameState, RuleResult } from '../types';
import { createInitialState, INITIAL_CASH } from '../initialState';
import { sampleEvents } from '../sampleData';
import { giveProperty, setupState } from './testUtils';

// 価格改定用の固定乱数: 0.5 でノイズが 0 になり、期待成長率のみが効く
const rand = () => 0.5;

// 価格改定の振れ幅や入金額だけを比べるケースでは、予兆の判定を外れに固定する。
// 3月末には判定が済んでいるので、改定時は指定された乱数をそのまま使う。
function advanceWithoutSurprises(state: GameState, priceDraw = rand) {
  return advanceMonth(state, state.currentMonth === 3 ? priceDraw : () => 0.99);
}

// 中央ベーカリー: 価格 1200G × 収益率 0.12 = 年間 144G
const BAKERY = 'prop-central-bakery';
const BAKERY_INCOME = 144;
// 海鮮食堂(ベイサイド地域): 価格 900G × 収益率 0.18 = 年間 162G
const SEAFOOD = 'prop-harbor-seafood';
const SEAFOOD_INCOME = 162;

function unwrap(result: RuleResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('calculatePropertyIncome', () => {
  it('価格 × 基礎収益率で年間収益を計算する', () => {
    const state = setupState();
    const bakery = state.properties.find((p) => p.id === BAKERY)!;
    expect(calculatePropertyIncome(bakery, 'midtown', state.economicState)).toBe(BAKERY_INCOME);
  });
});

describe('月末の収益と年度末の入金', () => {
  it.each([
    [4, 12],
    [7, 9],
    [12, 4],
    [1, 3],
    [3, 1],
  ])('%i月取得なら%dヶ月分。丸めは年度内の全物件を合算してから行う', (month, months) => {
    let state = giveProperty(setupState(), '0', BAKERY);
    state = giveProperty(state, '0', SEAFOOD);
    state = { ...state, currentMonth: month };
    for (let i = 0; i < months; i++) state = advanceWithoutSurprises(state);
    const expected = Math.round(((BAKERY_INCOME + SEAFOOD_INCOME) * months) / 12);
    expect(state.players[0].cash).toBe(INITIAL_CASH + expected);
    expect(state.players[0].accruedIncomeTwelfths).toBe(0);
    expect(settleYear(state).players[0].cash).toBe(INITIAL_CASH + expected);
    expect(state.players[1].cash).toBe(INITIAL_CASH);
  });

  it('決算前に終わる好況は有効な2ヶ月だけ増額する。未入金分は現金化しても総資産を変えない', () => {
    const owns = giveProperty(setupState(), '0', SEAFOOD);
    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!;
    const applied = applyEconomicEvent(owns, { ...boom, durationMonths: 2 });
    if (!applied.ok) throw new Error(applied.reason);
    let state = applied.state;
    for (let i = 0; i < 11; i++) state = advanceWithoutSurprises(state);
    expect(state.economicState.activeModifiers).toHaveLength(0);
    const player = state.players[0];
    expect(player.cash).toBe(INITIAL_CASH);
    expect(accruedIncome(player)).toBe(162); // (2 × 243 + 9 × 162) / 12
    expect(player.netWorth).toBe(INITIAL_CASH + 900 + 162);
    const paid = settleYear(state);
    expect(paid.players[0].netWorth).toBe(player.netWorth);
    expect(paid.players[0].cash).toBe(player.cash + 162);
    const next = advanceMonth({ ...state, gameLengthYears: 1 }, rand);
    expect(next.players[0].cash).toBe(INITIAL_CASH + 176);
    expect(next.finalRanking[0].netWorth).toBe(INITIAL_CASH + 900 + 176);
    expect(advanceMonth(next, rand)).toBe(next);
  });
});

describe('決算履歴', () => {
  it('価格改定後の年次順位と最終順位を記録する。入金済みの金額を翌期に持ち越さない', () => {
    const start = giveProperty(setupState(), '1', BAKERY);
    let state = { ...start, gameLengthYears: 2 };
    for (let i = 0; i < 11; i++) state = advanceWithoutSurprises(state);
    expect(state.settlementHistory).toHaveLength(1);
    const april = advanceWithoutSurprises(state);
    const [opening, first] = april.settlementHistory;
    expect(opening.ranking.map((p) => p.rank)).toEqual([1, 1]);
    expect(first.ranking).toEqual(
      buildFinalRanking(april).map((entry) => ({
        ...entry,
        income: entry.playerId === '1' ? BAKERY_INCOME : 0,
      })),
    );
    expect(first.ranking[0].netWorth).toBe(april.players[1].netWorth);
    const saved = structuredClone(first);
    let end = april;
    for (let i = 0; i < 12; i++) end = advanceWithoutSurprises(end);
    expect(end.settlementHistory).toHaveLength(3);
    expect(end.settlementHistory[1]).toEqual(saved);
    const last = end.settlementHistory[2];
    expect(last).toMatchObject({ year: 2, month: 3, early: false });
    expect(last.ranking).toMatchObject(end.finalRanking);
    expect(last.ranking[0].income).toBe(end.players[1].cash - april.players[1].cash);
    expect(advanceMonth(end, rand)).toBe(end);
  });

  it('3月の破産で途中終了したときも前月までの清算のみ。破産者は入金なし', () => {
    const before = giveProperty(setupState(), '0', BAKERY);
    let march = before;
    for (let i = 0; i < 11; i++) march = advanceWithoutSurprises(march);
    const result = declareBankruptcy(march, '1');
    if (!result.ok) throw new Error(result.reason);
    const last = result.state.settlementHistory.at(-1)!;
    expect(last).toMatchObject({ year: 1, month: 3, early: true });
    expect(last.ranking[0]).toMatchObject({ income: accruedIncome(march.players[0]), rank: 1 });
    expect(last.ranking[1]).toMatchObject({ income: 0, bankrupt: true, rank: 2 });
    expect(last.ranking[0].netWorth).toBe(march.players[0].netWorth);
  });
});

describe('月末の帰属', () => {
  it('評価倍率の低下は物件評価額だけを下げ、未入金収益は負担できる現金に含めない', () => {
    const department = 'prop-central-department';
    const start = giveProperty(setupState(), '0', department);
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!;
    const applied = unwrap(applyEconomicEvent(start, slump));
    const next = advanceMonth(applied, rand);
    const owner = buildHoldings(next)[0];
    expect(owner).toMatchObject({
      propertyValue: 2800,
      cash: INITIAL_CASH,
      accruedIncome: 33,
      expectedPayout: 400,
    });
    expect(owner.netWorth).toBe(INITIAL_CASH + 2800 + 33);
    const short = updatePlayer(next, '0', (p) => ({ ...p, cash: 1199 }));
    expect(buyProperty(short, '0', BAKERY)).toMatchObject({ ok: false });
  });

  it('2月の収益は売り手に残り、3月分だけ買い手に入る', () => {
    const start = { ...setupState(), currentMonth: 2, gameLengthYears: 1 };
    const bought = unwrap(buyProperty(start, '0', BAKERY));
    const march = advanceMonth(bought, rand);
    const offered = unwrap(
      createTradeOffer(march, {
        fromPlayerId: '1',
        toPlayerId: '0',
        offeredCash: 1200,
        requestedCash: 0,
        offeredPropertyIds: [],
        requestedPropertyIds: [BAKERY],
      }),
    );
    const traded = unwrap(acceptTradeOffer(offered, offered.pendingTradeOffer!.id));
    const [seller, buyer] = buildHoldings(traded);
    expect(seller).toMatchObject({
      cash: INITIAL_CASH,
      propertyValue: 0,
      accruedIncome: 12,
      expectedPayout: 12,
    });
    expect(buyer).toMatchObject({
      cash: INITIAL_CASH - 1200,
      propertyValue: 1200,
      accruedIncome: 0,
      expectedPayout: 12,
    });
    const end = advanceMonth(traded, rand);
    expect(end.players.map((p) => p.cash)).toEqual([INITIAL_CASH + 12, INITIAL_CASH - 1200 + 12]);
    expect(end.players.map((p) => p.netWorth)).toEqual([INITIAL_CASH + 12, INITIAL_CASH + 12]);
    expect(end.winnerPlayerIds).toEqual(['0', '1']);
  });

  it('未入金収益は使えず、破産で失う。再購入した人には新しい保有分だけ入る', () => {
    const start = giveProperty(setupState(3), '0', BAKERY);
    const may = advanceMonth(start, rand);
    // 物件を緊急売却しても1G足りない。未入金分は引き落としに使えない。
    const failed = unwrap(chargePlayer(may, '0', INITIAL_CASH + 840 + 1, '不足'));
    expect(failed.players[0]).toMatchObject({
      netWorth: 0,
      cash: 0,
      accruedIncomeTwelfths: 0,
      status: { bankrupt: true },
    });
    const repurchased = unwrap(buyProperty(failed, '1', BAKERY));
    const june = advanceMonth(repurchased, rand);
    expect(june.players.map(accruedIncome)).toEqual([0, 12, 0]);
    const end = unwrap(chargePlayer(june, '2', INITIAL_CASH + 1, '不足'));
    expect(end.gameOver).toBe(true);
    expect(end.players[1].cash).toBe(INITIAL_CASH - 1200 + 12);
    expect(end.finalRanking[0].netWorth).toBe(june.players[1].netWorth);
    expect(end.players.every((p) => p.accruedIncomeTwelfths === 0)).toBe(true);
  });
});

describe.each([
  {
    scenarioId: 'econopolis',
    stable: 'prop-market-greengrocer',
    growth: 'prop-airport-dutyfree',
    risky: 'prop-techpark-startup',
    first: 'prop-techpark-datacenter',
    second: 'prop-market-arcade',
    extra: 544,
  },
  {
    scenarioId: 'tokyo-subway',
    stable: 'G02-ribbon',
    growth: 'G08-systems',
    risky: 'G01-startup',
    first: 'Z14-hotel',
    second: 'G02-ribbon',
    extra: 381,
  },
])('$scenarioId の投資と再投資', ({ scenarioId, stable, growth, risky, first, second, extra }) => {
  // 移動・駅の抽選を切り離し、4月に同じ元手で購入。価格改定の乱数だけを固定する。
  function purchase(state: GameState, id: string) {
    const property = state.properties.find((p) => p.id === id)!;
    const arrived = updatePlayer(state, '0', (p) => ({
      ...p,
      currentStationId: property.stationId,
    }));
    return unwrap(buyProperty(arrived, '0', id));
  }

  function finish(state: GameState, random = rand) {
    while (!state.gameOver) state = advanceWithoutSurprises(state, random);
    return state.players[0].netWorth;
  }

  it('長期でも決算は年1件で増え、同じ操作・乱数で最終順位まで再現できる', () => {
    const run = () => {
      let state = purchase(createInitialState(4, { scenarioId, gameLengthYears: 10 }), stable);
      for (let i = 0; i < 120; i++) state = advanceWithoutSurprises(state);
      expect(state.gameOver).toBe(true);
      expect(state.settlementHistory.map((s) => s.year)).toEqual(
        Array.from({ length: 11 }, (_, i) => i),
      );
      expect(state.settlementHistory.at(-1)!.ranking).toMatchObject(state.finalRanking);
      return state.settlementHistory;
    };
    expect(run()).toEqual(run());
  });

  it('1年は安定型の収益率、3年は成長性と値動きの幅が投資額あたりの増加に効く', () => {
    function gain(id: string, years: number, draw = 0.5) {
      const start = createInitialState(2, { scenarioId, gameLengthYears: years });
      const invested = purchase(start, id);
      return (
        (finish(invested, () => draw) - INITIAL_CASH) / (INITIAL_CASH - invested.players[0].cash)
      );
    }

    expect(gain(stable, 1)).toBeGreaterThan(gain(growth, 1));
    expect(gain(growth, 3)).toBeGreaterThan(gain(stable, 3));
    expect(gain(risky, 3, 0)).toBeLessThan(gain(growth, 3, 0));
    expect(gain(risky, 3, 0.99999)).toBeGreaterThan(gain(growth, 3, 0.99999));
  });

  it('初年度の入金で買えるようになった物件に再投資すると3年目の総資産が増える', () => {
    let state = purchase(createInitialState(2, { scenarioId, gameLengthYears: 3 }), first);
    const cashBefore = state.players[0].cash;
    for (let i = 0; i < 12; i++) state = advanceWithoutSurprises(state);
    const price = state.properties.find((p) => p.id === second)!.price;
    expect(cashBefore).toBeLessThan(price);
    expect(state.players[0].cash).toBeGreaterThanOrEqual(price);
    const reinvested = purchase(state, second);
    expect(reinvested.players[0].netWorth).toBe(state.players[0].netWorth);
    expect(finish(reinvested) - finish(state)).toBe(extra);
  });
});

describe('calculateNetWorth', () => {
  it('現金 + 保有物件の評価額を返す', () => {
    let state = setupState();
    state = giveProperty(state, '0', BAKERY); // 価格 1200G
    const p0 = state.players.find((p) => p.id === '0')!;
    expect(calculateNetWorth(state, p0)).toBe(INITIAL_CASH + 1200);
  });

  it('評価額が下がるイベント中は総資産も下がる', () => {
    let state = setupState();
    state = giveProperty(state, '0', 'prop-central-department'); // retail / 4000G

    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!; // retail 評価 0.7 倍
    const applied = applyEconomicEvent(state, slump);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const p0 = applied.state.players.find((p) => p.id === '0')!;
    expect(calculateNetWorth(applied.state, p0)).toBe(INITIAL_CASH + Math.round(4000 * 0.7));
  });
});

describe('settleMonth', () => {
  it('期限切れの経済 modifier を除去する', () => {
    let state = setupState(); // 1年目4月開始
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!; // 6ヶ月継続
    const applied = applyEconomicEvent(state, slump);
    if (!applied.ok) throw new Error('unreachable');
    state = applied.state;
    expect(state.economicState.activeModifiers).toHaveLength(1);

    // 4月適用 + 6ヶ月 → 9月まで有効、10月の月次処理で除去される
    const inSeptember = settleMonth({ ...state, currentMonth: 9 });
    expect(inSeptember.economicState.activeModifiers).toHaveLength(1);

    const inOctober = settleMonth({ ...state, currentMonth: 10 });
    expect(inOctober.economicState.activeModifiers).toHaveLength(0);
  });
});

describe('advanceMonth', () => {
  it('通常の月は +1 される', () => {
    const state = setupState();
    const next = advanceMonth(state, rand);
    expect(next.currentMonth).toBe(5);
    expect(next.currentYear).toBe(1);
  });

  it('12月から5ヶ月の好況を3月末までの予想と入金、新価格の4月分に反映し、5月に失効する', () => {
    const owns = giveProperty(setupState(), '0', SEAFOOD);
    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!;
    const december = unwrap(
      applyEconomicEvent({ ...owns, currentMonth: 12 }, { ...boom, durationMonths: 5 }),
    );
    expect(december.economicState.activeModifiers[0].expiresAfter).toEqual({ year: 2, month: 4 });
    expect(buildHoldings(december)[0].expectedPayout).toBe(81); // 243 × 4/12
    let draws = 0;
    const january = advanceMonth(december, () => {
      draws++;
      return rand();
    });
    expect(draws).toBe(1); // 1月の予兆の抽選のみ
    expect(january.properties).toEqual(december.properties);
    expect(january).toMatchObject({ currentYear: 1, currentMonth: 1 });
    expect(january.players[0].cash).toBe(INITIAL_CASH);
    expect(buildHoldings(january)[0]).toMatchObject({ accruedIncome: 20, expectedPayout: 81 });
    const march = advanceWithoutSurprises(advanceWithoutSurprises(january));
    const april = advanceMonth(march, rand);
    expect(april).toMatchObject({ currentYear: 2, currentMonth: 4 });
    expect(april.players[0]).toMatchObject({ cash: INITIAL_CASH + 81, accruedIncomeTwelfths: 0 });
    // 基準成長率−2%で価格は882Gに改定。4月だけ好況で年換算238G、5月以降は159G。
    expect(buildHoldings(april)[0]).toMatchObject({ propertyValue: 882, expectedPayout: 166 });
    const may = advanceMonth(april, rand);
    expect(may.economicState.activeModifiers).toHaveLength(0);
    expect(may.players[0].accruedIncomeTwelfths).toBe(238);
    expect(buildHoldings(may)[0].expectedPayout).toBe(166);
  });

  it('3月末に年次決算が走り、翌年度の4月になる', () => {
    let state = setupState();
    state = giveProperty(state, '0', BAKERY);
    state = { ...state, currentMonth: 3 };

    const next = advanceMonth(state, rand);

    expect(next.currentYear).toBe(2);
    expect(next.currentMonth).toBe(4);
    const p0 = next.players.find((p) => p.id === '0');
    expect(p0?.cash).toBe(INITIAL_CASH + BAKERY_INCOME / 12); // 年次収益が支払われている
  });
});

describe('ゲーム終了(advanceMonth / buildFinalRanking)', () => {
  it('最終年より前の3月ではゲーム終了しない', () => {
    let state = setupState(); // gameLengthYears は既定の3年
    state = { ...state, currentYear: 2, currentMonth: 3 };

    const next = advanceMonth(state, rand);

    expect(next.gameOver).toBe(false);
    expect(next.currentYear).toBe(3);
    expect(next.currentMonth).toBe(4);
    expect(next.finalRanking).toHaveLength(0);
  });

  it('最終年の3月終了時に年次決算を経てゲーム終了する', () => {
    let state = setupState();
    state = giveProperty(state, '0', BAKERY); // 価格 1200G / 年間収益 144G
    state = { ...state, currentYear: state.gameLengthYears, currentMonth: 3 };

    const next = advanceMonth(state, rand);

    expect(next.gameOver).toBe(true);
    // 年は繰り上がらず最終年の3月のまま
    expect(next.currentYear).toBe(state.gameLengthYears);
    expect(next.currentMonth).toBe(3);

    // 年次決算(3月分 12G)が支払われたうえで総資産が再計算されている
    const p0Entry = next.finalRanking.find((e) => e.playerId === '0');
    expect(p0Entry?.netWorth).toBe(INITIAL_CASH + BAKERY_INCOME / 12 + 1200);
  });

  it('総資産降順のランキングが確定し、1位が勝者になる', () => {
    let state = setupState(3);
    state = giveProperty(state, '1', BAKERY); // p1 だけ物件あり → 総資産・収益とも最大
    state = { ...state, currentYear: state.gameLengthYears, currentMonth: 3 };

    const next = advanceMonth(state, rand);

    expect(next.winnerPlayerIds).toEqual(['1']);
    expect(next.finalRanking.map((e) => e.playerId)).toEqual(['1', '0', '2']);
    // p0 と p2 は同額(初期現金のまま)なので同順位
    expect(next.finalRanking.map((e) => e.rank)).toEqual([1, 2, 2]);
  });

  it('同額1位の場合は複数勝者(同率優勝)になる', () => {
    let state = setupState(2); // 両者とも初期現金のみで同額
    state = { ...state, currentYear: state.gameLengthYears, currentMonth: 3 };

    const next = advanceMonth(state, rand);

    expect(next.gameOver).toBe(true);
    expect(next.winnerPlayerIds).toHaveLength(2);
    expect(next.winnerPlayerIds).toContain('0');
    expect(next.winnerPlayerIds).toContain('1');
    expect(next.finalRanking.map((e) => e.rank)).toEqual([1, 1]);
  });

  it('buildFinalRanking は同額を同順位にし、次の順位を人数分飛ばす(1,1,3)', () => {
    let state = setupState(3);
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === '2' ? { ...p, netWorth: 5000 } : { ...p, netWorth: 12000 },
      ),
    };

    const ranking = buildFinalRanking(state);

    expect(ranking.map((e) => e.rank)).toEqual([1, 1, 3]);
    expect(ranking[2].playerId).toBe('2');
  });
});
