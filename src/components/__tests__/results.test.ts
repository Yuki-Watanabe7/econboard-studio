import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { shopOffers } from '../../game/data/items';
import { EconBoardGame } from '../../game/game';
import { chargePlayer } from '../../game/rules/bankruptcy';
import { sellProperties } from '../../game/rules/sales';
import { applyCashEvent } from '../../game/rules/cashEvents';
import { resolveDestinationArrival } from '../../game/rules/destination';
import { applyEconomicEvent } from '../../game/rules/economy';
import { updatePlayer } from '../../game/rules/helpers';
import { buyShopItem, handleUseItem, isInventoryFull } from '../../game/rules/items';
import { movePlayer } from '../../game/rules/movement';
import { advanceMonth, recalculateAllNetWorth } from '../../game/rules/settlement';
import { acceptTradeOffer, createTradeOffer } from '../../game/rules/trade';
import { getGameScenario } from '../../game/scenarios';
import { sampleCashEvents, sampleEvents, sampleItems } from '../../game/sampleData';
import { DEFAULT_GAME_SETUP, toInitialStateOptions } from '../../game/setup';
import type { GameState, PlayerId, RuleResult } from '../../game/types';
import { giveProperty, setupState } from '../../game/__tests__/testUtils';
import { growthRate } from '../results/growth';
import { SettlementHistory } from '../results/Settlement';
import { GameLog } from '../GameLog';
import { GameHeader } from '../GameHeader';
import { PlayerSummary } from '../PlayerSummary';
import {
  MAX_PANELS,
  RESUME_MS,
  awaitingVictory,
  advancePanels,
  dismissPanel,
  feedHighlights,
  feedTiming,
  heldDestination,
  holdDuration,
  nextDue,
  pushPanel,
  resumePanels,
  revealPanels,
  revealedLogLimit,
  visibleRows,
  type FeedPanel,
} from '../results/feed';
import { MapHighlight } from '../results/MapHighlight';
import { reactionFor } from '../results/reaction';
import { ResultFeed } from '../results/ResultFeed';
import {
  buildResultRows,
  diffBalances,
  formatMultiplier,
  formatSignedMoney,
  newLogs,
  type ResultContext,
  type ResultRow,
} from '../results/results';

const context: ResultContext = {
  items: sampleItems,
  economicEvents: sampleEvents,
  cashEvents: sampleCashEvents,
};

function ok(result: RuleResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 1回の操作の前後から、結果の行を組み立てる(画面と同じ手順) */
function rowsOf(before: GameState, after: GameState, ctx: ResultContext = context): ResultRow[] {
  return buildResultRows(after, newLogs(before, after), ctx, diffBalances(before, after));
}

function cashEvent(id: string) {
  const event = sampleCashEvents.find((e) => e.id === id);
  if (!event) throw new Error(id);
  return event;
}

function setCash(state: GameState, playerId: PlayerId, cash: number): GameState {
  return recalculateAllNetWorth(updatePlayer(state, playerId, (p) => ({ ...p, cash })));
}

/** 行の金額をプレイヤーごとに合計する */
function totals(rows: ResultRow[]): Map<string, number> {
  const sum = new Map<string, number>();
  for (const row of rows) {
    for (const a of row.amounts) sum.set(a.playerId, (sum.get(a.playerId) ?? 0) + a.amount);
  }
  return sum;
}

describe('結果の行(buildResultRows)', () => {
  it('目的地に着いたら、報酬 → 次の目的地 → 駅の効果の順に並び、金額は実際に動いた額になる', () => {
    // 目的地を所持金イベント駅(温泉郷)にして、そこへ着いたところで維持費(物件2件)を払う
    let start = giveProperty(setupState(), '0', 'prop-central-bakery');
    start = giveProperty(start, '0', 'prop-market-arcade');
    start = { ...start, currentDestinationStationId: 'hot-spring' };
    let after = ok(movePlayer(start, '0', 'hot-spring'));
    after = ok(resolveDestinationArrival(after, '0', () => 0));
    after = ok(applyCashEvent(after, '0', cashEvent('cash-maintenance')));

    const rows = rowsOf(start, after);
    expect(rows.map((r) => r.kind)).toEqual([
      'destinationReached',
      'destinationChanged',
      'cashEvent',
    ]);
    const [reached, next, maintenance] = rows;
    expect(reached.milestone).toBe('arrival');
    expect(next.milestone).toBeUndefined();
    expect(reached.title).toBe('プレイヤー1が温泉郷に到着!');
    expect(reached.amounts).toEqual([
      { playerId: '0', amount: start.currentDestinationReward, label: '報酬' },
    ]);
    expect(reached.stationId).toBe('hot-spring');
    // 次の目的地の行は、見せるまで前の目的地(到着した駅)を保つための情報を持つ
    expect(next.stationId).toBe(after.currentDestinationStationId);
    expect(next.notes.join('')).toContain(
      `先着で +${after.currentDestinationReward.toLocaleString()}G`,
    );
    expect(next.previousDestinationId).toBe('hot-spring');
    expect(maintenance.tone).toBe('loss');
    expect(maintenance.notes).toContain('保有物件2件 × 300G');
    expect(maintenance.amounts).toEqual([{ playerId: '0', amount: -600, label: '支払い' }]);
    expect(rows.map(reactionFor)).toEqual([
      { guide: 'conductor', expression: 'happy' },
      null,
      { guide: 'conductor', expression: 'sad' },
    ]);
    // 行の金額の合計 = 実際の現金の変化
    expect(totals(rows).get('0')).toBe(after.players[0].cash - start.players[0].cash);
    expect(rows.map((r) => r.logId)).toEqual([...rows.map((r) => r.logId)].sort((a, b) => a - b));
  });

  it('緊急売却の手取りと一度だけ引き落とした請求額を順に表示する', () => {
    const base = setupState();
    const property = base.properties[0];
    const state = giveProperty(base, '0', property.id);
    const amount = state.players[0].cash + 1;
    const pending = ok(chargePlayer(state, '0', amount, '納税'));
    const paid = ok(sellProperties(pending, '0', [property.id], pending.pendingPayment!.id));
    const rows = rowsOf(pending, paid);
    expect(rows.map((r) => r.kind)).toEqual(['propertiesSold', 'cash']);
    expect(rows[0].notes.join('')).toContain(property.name);
    expect(rows[0].amounts[0].amount).toBe(Math.floor(property.price * 0.7));
    expect(rows[0].metrics).toEqual([
      '保有 −1件',
      `総資産 ${formatSignedMoney(rows[0].amounts[0].amount - property.price)}`,
    ]);
    expect(rows[1].amounts[0].amount).toBe(-amount);
  });

  it('支払えない所持金イベントは不足額を添え、続けて破産の行を出す', () => {
    const start = setCash(giveProperty(setupState(3), '0', 'prop-central-bakery'), '0', 100);
    const after = ok(applyCashEvent(start, '0', cashEvent('cash-local-tax')));
    const rows = rowsOf(start, after);
    expect(rows.map((r) => r.kind)).toEqual(['cashEvent', 'bankrupt']);
    expect(rows[0].tone).toBe('bankrupt');
    expect(rows[0].art).toMatchObject({ signal: 'down', major: true });
    expect(rows[0].amounts).toEqual([{ playerId: '0', amount: -100, label: '支払い' }]);
    expect(rows[0].notes).toContain('900G が足りず、支払いきれなかった');
    expect(rows[1].title).toBe('プレイヤー1が破産して脱落');
    expect(rows[1].notes[0]).toContain('中央ベーカリー');
  });

  it('保有物件のない維持費は 0G の支払いとして示す(収入とは書かない)', () => {
    const start = setupState();
    const rows = rowsOf(start, ok(applyCashEvent(start, '0', cashEvent('cash-maintenance'))));
    expect(rows[0].amounts).toEqual([{ playerId: '0', amount: -0, label: '支払い' }]);
    expect(formatSignedMoney(-0)).toBe('0G');
    expect(rows[0].art).toMatchObject({ signal: 'flat' });
    expect(reactionFor(rows[0])?.expression).toBe('calm');
  });

  it('補助金は現金が最も少ないプレイヤーが受け取り、そのことを同じ行に示す', () => {
    const start = setCash(setupState(), '1', 500);
    const rows = rowsOf(start, ok(applyCashEvent(start, '0', cashEvent('cash-subsidy'))));
    expect(rows).toHaveLength(1);
    expect(rows[0].tone).toBe('gain');
    expect(rows[0].playerId).toBe('1');
    expect(rows[0].art).toMatchObject({ signal: 'up' });
    expect(reactionFor(rows[0])).toEqual({ guide: 'conductor', expression: 'happy' });
    expect(rows[0].amounts).toEqual([{ playerId: '1', amount: 1500, label: '収入' }]);
    expect(rows[0].notes).toContain('現金が最も少ないプレイヤー2が受け取った');
  });

  it('保留時は請求だけを示し、緊急売却後の支払いを別に記録する', () => {
    const start = setCash(giveProperty(setupState(), '0', 'prop-central-department'), '0', 200);
    const held = ok(applyCashEvent(start, '0', cashEvent('cash-local-tax')));
    const [row] = rowsOf(start, held);
    expect(row.art).toMatchObject({ signal: 'held' });
    expect(reactionFor(row)?.expression).toBe('worried');
    expect(row.amounts).toEqual([]);
    expect(row.tags[0].text).toContain('1,000G');
    const paid = ok(
      sellProperties(held, '0', ['prop-central-department'], held.pendingPayment!.id),
    );
    const payment = rowsOf(held, paid);
    expect(payment.map((r) => r.kind)).toEqual(['propertiesSold', 'cash']);
    expect(payment.map((r) => reactionFor(r)?.expression)).toEqual([undefined, 'sad']);
    const history = renderToStaticMarkup(createElement(GameLog, { state: paid, logs: paid.logs }));
    expect(history.match(/data-kind="cashEvent"/g)).toHaveLength(1);
    expect(history).not.toContain('data-guide');
    expect(history).toContain('請求額');
  });

  it('支給先と実際の金額はログの文章や後の残高に依存しない', () => {
    const start = setCash(setupState(), '1', 500);
    const after = ok(applyCashEvent(start, '0', cashEvent('cash-subsidy')));
    const logs = newLogs(start, after).map((log) => ({ ...log, message: '別の表現' }));
    const state = setCash(after, '1', 30000);
    const history = renderToStaticMarkup(createElement(GameLog, { state, logs }));
    expect(history).toContain('プレイヤー2');
    expect(history).toContain('+1,500G');
    expect(history).not.toContain('プレイヤー1');
    expect(history.match(/<summary>/g)).toHaveLength(1);
  });

  it('資産税は計算の元にした総資産を内訳に示す', () => {
    const start = setupState();
    const rows = rowsOf(start, ok(applyCashEvent(start, '0', cashEvent('cash-asset-tax'))));
    expect(rows[0].notes).toContain('総資産 10,000G の 5%');
    expect(rows[0].amounts[0].amount).toBe(-500);
  });

  it('経済イベントは効果・期限の札と、対象の物件を持つプレイヤーの総資産の変化を示す', () => {
    const start = recalculateAllNetWorth(
      giveProperty(setupState(), '1', 'prop-central-department'),
    );
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!;
    const rows = rowsOf(start, ok(applyEconomicEvent(start, slump)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'economicEvent', tone: 'news', title: '小売不況' });
    expect(rows[0].tags).toEqual([
      { text: '小売の評価額 −30%', trend: 'down' },
      { text: '1年目9月まで(6ヶ月)' },
    ]);
    expect(rows[0].holdings).toEqual([{ playerId: '1', propertyCount: 1, netWorthChange: -1200 }]);
    expect(reactionFor(rows[0])).toEqual({ guide: 'reporter', expression: 'sad' });

    const boom = sampleEvents.find((e) => e.id === 'ev-bayside-boom')!;
    const nobody = rowsOf(start, ok(applyEconomicEvent(start, boom)));
    expect(nobody[0].tags[0]).toEqual({ text: 'ベイサイドの収益 +50%', trend: 'up' });
    expect(nobody[0].notes).toContain('対象の物件を持っているプレイヤーはいない');
    expect(reactionFor(nobody[0])?.expression).toBe('calm');
  });

  it('複数の効果の上昇と下落を分け、履歴には発生時の保有者だけを示す', () => {
    const start = recalculateAllNetWorth(
      giveProperty(setupState(), '1', 'prop-central-department'),
    );
    const event = {
      ...sampleEvents[0],
      effects: [...sampleEvents[0].effects, ...sampleEvents[1].effects],
    };
    const after = ok(applyEconomicEvent(start, event));
    const [row] = rowsOf(start, after, { ...context, economicEvents: [event] });
    expect(row.art).toMatchObject({ signal: 'mixed', major: true });
    expect(reactionFor(row)?.expression).toBe('surprised');
    expect(row.holdings).toEqual([{ playerId: '1', propertyCount: 1, netWorthChange: -1200 }]);
    const changed = {
      ...after,
      players: after.players.map((p) => ({ ...p, ownedPropertyIds: [] })),
    };
    const [saved] = buildResultRows(
      changed,
      newLogs(start, after),
      { ...context, economicEvents: [event] },
      [],
    );
    expect(saved.holdings).toEqual(row.holdings);
  });

  it('同じ出来事が予兆より早く起きたときだけ実現の行が出て、予定月は重複しない', () => {
    const start = setupState();
    const event = sampleEvents[0];
    const announced = {
      ...start,
      economicState: {
        ...start.economicState,
        forecast: { eventId: event.id, due: { year: 1, month: 6 } },
      },
    };
    const early = ok(applyEconomicEvent(announced, event));
    const june = advanceMonth(
      advanceMonth(early, () => 0),
      () => 0,
    );
    const events = rowsOf(announced, june);
    expect(events.map((r) => r.kind)).toEqual(['economicEvent']);
    expect(events[0].kicker).toContain('早期');
    expect(events[0].art).toMatchObject({ major: true });
  });

  it('ショップの購入は支払いをその行の代金にまとめ、1行で示す', () => {
    const offer = shopOffers.find((o) => o.itemId === 'double-dice')!;
    const start = setupState();
    const after = ok(buyShopItem(start, '0', offer, sampleItems));
    const rows = rowsOf(start, after);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'itemGained', kicker: 'ショップで購入' });
    expect(rows[0].amounts).toEqual([{ playerId: '0', amount: -offer.price, label: '購入' }]);
    expect(reactionFor(rows[0])?.expression).toBe('happy');
    expect(rows[0].metrics).toEqual(['所持 +1個']);
  });

  it('所持上限で入手できなかったときは、入手数・お祝い・代金を付けない', () => {
    const G = setupState();
    const [blocked] = buildResultRows(
      G,
      [{ ...G.logs[0], detail: { kind: 'itemBlocked', playerId: '0', limit: 5 } }],
      context,
      [],
    );
    expect(blocked.metrics).toBeUndefined();
    expect(blocked.milestone).toBeUndefined();
    expect(blocked.amounts).toEqual([]);
    expect(reactionFor(blocked)).toBeNull();
  });

  it('サイコロ系のアイテムは使ったことだけを示し、出目には触れない(出目はサイコロの演出で見せる)', () => {
    const start = createWithItems(['double-dice', 'grant-cash-small']);
    const dice = start.players[0].inventory.find((i) => i.itemId === 'double-dice')!;
    const rolled = ok(handleUseItem(start, '0', dice.instanceId, sampleItems, () => 0.5));
    const [row] = rowsOf(start, rolled);
    expect(row).toMatchObject({ kind: 'itemUsed', title: 'プレイヤー1がダブルダイスを使った' });
    expect(row.metrics).toEqual(['所持 −1個']);
    expect(row.notes).toEqual(['サイコロを2個振る']);
    expect(JSON.stringify(row)).not.toContain(String(rolled.lastDiceRoll));

    const cash = start.players[0].inventory.find((i) => i.itemId === 'grant-cash-small')!;
    const granted = ok(handleUseItem(start, '0', cash.instanceId, sampleItems, () => 0));
    expect(rowsOf(start, granted)[0].amounts).toEqual([
      { playerId: '0', amount: 500, label: '受け取り' },
    ]);
  });

  it('トレードの提案と成立は、誰が何を渡したかと双方の現金の動きを示す', () => {
    const owned = giveProperty(setupState(), '1', 'prop-central-hotel');
    const proposed = ok(
      createTradeOffer(owned, {
        fromPlayerId: '0',
        toPlayerId: '1',
        offeredCash: 1500,
        requestedCash: 0,
        offeredPropertyIds: [],
        requestedPropertyIds: ['prop-central-hotel'],
      }),
    );
    const [offerRow] = rowsOf(owned, proposed);
    expect(offerRow).toMatchObject({ kind: 'trade', kicker: 'トレードの提案' });
    expect(offerRow.notes).toContain('プレイヤー1から: 1,500G');

    const accepted = ok(acceptTradeOffer(proposed, proposed.pendingTradeOffer!.id));
    const [row] = rowsOf(proposed, accepted);
    expect(row).toMatchObject({
      kicker: 'トレード成立',
      title: 'プレイヤー1とプレイヤー2の取引が成立',
    });
    expect(row.notes).toContain('プレイヤー2から: シティホテル');
    expect(row.amounts).toEqual([
      { playerId: '0', amount: -1500, label: '取引' },
      { playerId: '1', amount: 1500, label: '取引' },
    ]);
  });

  it('年次決算は1行にまとめて物件価格の改定を添え、最終年ならゲーム終了の行が続く', () => {
    let start = giveProperty(setupState(), '0', 'prop-central-hotel');
    // 3月の決算だけを検証するため、開始月の予兆を解除する。
    start = {
      ...recalculateAllNetWorth(start),
      currentMonth: 3,
      economicState: { activeModifiers: [] },
    };
    const midGame = advanceMonth(start, () => 0.5);
    const rows = rowsOf(start, midGame);
    expect(rows.map((r) => r.kind)).toEqual(['propertyIncome', 'forecast']);
    expect(rows[1].art).toMatchObject({ signal: 'pending' });
    expect(rows[0].kicker).toBe('1年目3月末の決算');
    expect(reactionFor(rows[0])).toEqual({ guide: 'reporter', expression: 'calm' });
    // 収益のないプレイヤーの金額の札は出さない
    expect(rows[0].amounts.map((a) => a.playerId)).toEqual(['0']);
    expect(rows[0].tags.map((t) => t.text)[0]).toMatch(/^物件価格 上昇\d+件$/);

    // 2月末までの11ヶ月分は総資産に入っている。決算で増える総資産は3月の45Gだけ。
    let before = { ...start, currentMonth: 4, gameLengthYears: 1 };
    for (let i = 0; i < 11; i++) before = advanceMonth(before, () => 0.99);
    const lastYear = advanceMonth(before, () => 0.5);
    const final = rowsOf(before, lastYear);
    expect(final.map((r) => r.kind)).toEqual(['propertyIncome', 'gameOver']);
    expect(final[0].amounts).toEqual([{ playerId: '0', label: '入金', amount: 540 }]);
    expect(final[0].notes.join(' ')).toContain('総資産の変化');
    expect(final[0].notes.join(' ')).toContain('プレイヤー1 +45G');
    const closing = final[0].settlement!;
    expect(closing.previous.year).toBe(0);
    expect(closing.current.ranking[0]).toMatchObject({ playerId: '0', income: 540 });
    expect(closing.current.ranking[0].netWorth).toBe(lastYear.finalRanking[0].netWorth);
    const scheduled = push([], final, 0);
    expect(awaitingVictory(scheduled[0])).toBe(true);
    expect(nextDue(scheduled)).toBe(full.staggerMs * 2);
    expect(awaitingVictory(advancePanels(scheduled, full.staggerMs * 2, full)[0])).toBe(false);
    expect(awaitingVictory(push([], final, 0, feedTiming('off'))[0])).toBe(false);
    expect(awaitingVictory(revealPanels(scheduled, 1, full)[0])).toBe(false);
    expect(final[1].title).toBe('優勝 プレイヤー1');
    expect(reactionFor(final[1])?.expression).toBe('happy');
  });

  it('移動・サイコロ・月の進行など、盤面や操作部が別に見せる変化は行にしない', () => {
    const start = setupState();
    const moved = ok(movePlayer(start, '0', 'riverside'));
    expect(rowsOf(start, moved)).toEqual([]);
    expect(
      rowsOf(
        start,
        advanceMonth(start, () => 0),
      ),
    ).toEqual([]);
  });

  it('前後の状態から、現金・総資産が動いたプレイヤーだけの変化を出す', () => {
    const start = setupState();
    const after = setCash(start, '1', 12000);
    expect(diffBalances(start, after)).toEqual([{ playerId: '1', cash: 2000, netWorth: 2000 }]);
    expect(diffBalances(start, start)).toEqual([]);
    expect(newLogs(start, start)).toEqual([]);
  });

  it('倍率と金額の表示', () => {
    expect(formatMultiplier(1.5)).toBe('+50%');
    expect(formatMultiplier(0.7)).toBe('−30%');
    expect(formatMultiplier(1.05)).toBe('+5%');
    expect(formatSignedMoney(2000)).toBe('+2,000G');
    expect(formatSignedMoney(-1500)).toBe('−1,500G');
  });
});

function createWithItems(itemIds: string[]): GameState {
  let state = setupState();
  state = {
    ...state,
    players: state.players.map((p) =>
      p.id === '0'
        ? { ...p, inventory: itemIds.map((itemId, i) => ({ instanceId: `t-${i}`, itemId })) }
        : p,
    ),
  };
  return state;
}

describe('実際の手番での結果の行(両シナリオ)', () => {
  for (const scenarioId of ['econopolis', 'tokyo-subway']) {
    it(`${scenarioId}: 1年分の手番で、行はログの順に並び、金額の合計は実際の現金の変化と一致する`, () => {
      const options = toInitialStateOptions({
        ...DEFAULT_GAME_SETUP,
        scenarioId,
        gameLengthYears: 1,
      });
      const client = Client<GameState>({
        game: {
          ...EconBoardGame,
          seed: `results-${scenarioId}`,
          setup: (ctx) => EconBoardGame.setup!(ctx, options),
        },
        numPlayers: 3,
      });
      const scenario = getGameScenario(client.getState()!.G);
      const ctx: ResultContext = {
        items: sampleItems,
        economicEvents: scenario.economicEvents,
        cashEvents: scenario.cashEvents,
      };
      const seen = new Set<string>();
      const seenLogIds = new Set<number>();
      const step = (act: () => void) => {
        const before = client.getState()!.G;
        act();
        const after = client.getState()!.G;
        if (after === before) return;
        const rows = rowsOf(before, after, ctx);
        const ids = rows.map((r) => r.logId);
        // ログの順(= ルールの解決順)で、同じログを二度行にしない
        expect(ids).toEqual([...ids].sort((a, b) => a - b));
        for (const id of ids) {
          expect(seenLogIds.has(id)).toBe(false);
          seenLogIds.add(id);
        }
        // 表示する金額の合計 = 実際の現金の変化(プレイヤーごと)
        const sum = totals(rows);
        for (const player of after.players) {
          const was = before.players.find((p) => p.id === player.id)!;
          expect(sum.get(player.id) ?? 0).toBe(player.cash - was.cash);
        }
        // 目的地の報酬 → 次の目的地(前後の目的地と一致する)
        const reached = rows.findIndex((r) => r.kind === 'destinationReached');
        const changed = rows.findIndex((r) => r.kind === 'destinationChanged');
        if (reached >= 0) {
          expect(changed).toBe(reached + 1);
          expect(rows[changed].previousDestinationId).toBe(before.currentDestinationStationId);
          expect(rows[changed].stationId).toBe(after.currentDestinationStationId);
          // 駅の効果は目的地の行の後
          expect(rows.slice(0, reached).every((r) => r.kind !== 'cashEvent')).toBe(true);
        }
        rows.forEach((r) => seen.add(r.kind));
      };

      for (let turn = 0; turn < 40 && !client.getState()!.G.gameOver; turn++) {
        const G = client.getState()!.G;
        const me = G.players.find((p) => p.id === G.currentPlayerId)!;
        const usable = me.inventory.find(
          (i) => i.itemId === 'grant-cash-small' || i.itemId === 'double-dice',
        );
        if (usable) step(() => client.moves.useItem(usable.instanceId));
        if (client.getState()!.G.turnStage === 'idle') step(() => client.moves.rollAndMove());
        const rolled = client.getState()!.G;
        const target = rolled.reachableStationIds.includes(rolled.currentDestinationStationId)
          ? rolled.currentDestinationStationId
          : rolled.reachableStationIds[rolled.reachableStationIds.length - 1];
        step(() => client.moves.moveTo(target));
        const payment = client.getState()!.G.pendingPayment;
        if (payment) {
          const payer = client.getState()!.G.players.find((p) => p.id === payment.playerId)!;
          step(() => client.moves.sellProperties(payer.ownedPropertyIds, payment.id));
          expect(client.getState()!.G.pendingPayment).toBeNull();
        }
        const arrived = client.getState()!.G;
        if (arrived.gameOver) break;
        const here = arrived.players.find((p) => p.id === arrived.currentPlayerId)!;
        const buyable = arrived.properties.find(
          (p) =>
            p.stationId === here.currentStationId &&
            p.ownerPlayerId === null &&
            p.price <= here.cash,
        );
        if (buyable) step(() => client.moves.buyProperty(buyable.id));
        const station = arrived.map.stations.find((s) => s.id === here.currentStationId);
        if (station?.stationType === 'shop' && !isInventoryFull(here)) {
          step(() => client.moves.buyShopItem('reroll-dice'));
        }
        step(() => client.moves.endTurn());
      }
      expect(client.getState()!.G.gameOver).toBe(true);
      for (const kind of ['propertyBought', 'itemUsed', 'propertyIncome', 'gameOver']) {
        expect(seen.has(kind as ResultRow['kind'])).toBe(true);
      }
    });
  }
});

/** テスト用の行 */
function row(logId: number, fields: Partial<ResultRow> = {}): ResultRow {
  return {
    logId,
    kind: 'cash',
    tone: 'info',
    art: { type: 'icon', icon: 'coin' },
    kicker: '',
    title: `行${logId}`,
    notes: [],
    tags: [],
    amounts: [],
    holdings: [],
    ...fields,
  };
}

describe('決算の比較', () => {
  it('差額が0・比較元が0・少額・減少の場合を区別する', () => {
    expect(growthRate(100, 100)).toBe('0%');
    expect(growthRate(0, 500)).toBe('—');
    expect(growthRate(10000, 10001)).toContain('未満');
    expect(growthRate(100, 75)).toBe('−25.0%');
    expect(growthRate(80, 100)).toBe('+25.0%');
  });

  it('収益の入金があっても総資産が減った場合はマイナス、同額なら同順位で示す', () => {
    const initial = setupState(3);
    const start = updatePlayer(initial, '1', (p) => ({
      ...p,
      cash: p.cash - 1000,
      accruedIncomeTwelfths: 1200,
    }));
    const end = advanceMonth({ ...start, currentMonth: 3, gameLengthYears: 1 }, () => 0.5);
    const html = renderToStaticMarkup(
      createElement(SettlementHistory, {
        history: end.settlementHistory,
        names: new Map(end.players.map((p) => [p.id, p.name])),
      }),
    );
    expect(html).toContain('−900G');
    expect(html).toContain('−9.0%');
    expect(html).toContain('100G');
    expect(html.match(/同率1位/g)).toHaveLength(2);
    expect(html).toContain('3位');
    expect(html).toContain('↓2');
  });
});

const full = feedTiming('full');

function push(panels: FeedPanel[], rows: ResultRow[], now: number, timing = full) {
  return pushPanel(
    panels,
    { rows, changes: [], lastLogId: rows[rows.length - 1].logId },
    now,
    timing,
  );
}

describe('結果の帯の進み方(feed)', () => {
  const arrival = [
    row(10, { kind: 'destinationReached', stationId: 'A', playerId: '0' }),
    row(11, { kind: 'destinationChanged', stationId: 'B', previousDestinationId: 'A' }),
    row(12, { kind: 'cashEvent' }),
  ];

  it('単発の入手・使用・購入は短く、相乗効果の内訳と到着報酬は読む時間を残す', () => {
    for (const kind of ['itemGained', 'itemUsed', 'propertyBought'] as const) {
      expect(nextDue(push([], [row(1, { kind })], 0))).toBeLessThan(full.holdMs);
    }
    const purchase = row(1, { kind: 'propertyBought', tags: [{ text: '成立 +10%' }] });
    expect(nextDue(push([], [purchase], 0))).toBe(full.holdMs);
    expect(nextDue(push([], [arrival[0]], 0))).toBe(full.holdMs);
  });

  it('行は1行ずつ見せ、すべて見せたらしばらくして閉じる', () => {
    let panels = push([], arrival, 0);
    expect(panels[0].shown).toBe(1);
    expect(nextDue(panels)).toBe(full.staggerMs);
    panels = advancePanels(panels, full.staggerMs, full);
    expect(panels[0].shown).toBe(2);
    panels = advancePanels(panels, full.staggerMs * 2, full);
    expect(panels[0].shown).toBe(3);
    const closeAt = full.staggerMs * 2 + holdDuration(3, full);
    expect(nextDue(panels)).toBe(closeAt);
    expect(advancePanels(panels, closeAt - 1, full)).toBe(panels);
    expect(advancePanels(panels, closeAt, full)).toEqual([]);
  });

  it('次の目的地の行を見せるまでは、到着した駅を目的地として保ち、その先のログも先に見せない', () => {
    let panels = push([], arrival, 0);
    expect(heldDestination(panels)).toBe('A');
    expect(revealedLogLimit(panels)).toBe(10);
    expect(feedHighlights(panels)).toEqual([
      { key: '10', stationId: 'A', tone: 'goal', playerId: '0' },
    ]);
    panels = advancePanels(panels, full.staggerMs, full);
    expect(heldDestination(panels)).toBeNull();
    expect(revealedLogLimit(panels)).toBe(11);
    expect(feedHighlights(panels).map((h) => h.tone)).toEqual(['goal', 'next']);
    panels = advancePanels(panels, full.staggerMs * 2, full);
    expect(revealedLogLimit(panels)).toBeNull();
  });

  it('演出なしでは、すべての行を一度に見せる(読む時間は残す)', () => {
    const off = feedTiming('off');
    const panels = push([], arrival, 0, off);
    expect(visibleRows(panels[0])).toHaveLength(3);
    expect(heldDestination(panels)).toBeNull();
    expect(nextDue(panels)).toBe(holdDuration(3, off));
  });

  it('新しい操作の結果が来たら、前の帯は残りの行をすぐに見せ、帯は最大枚数まで', () => {
    let panels = push([], arrival, 0);
    panels = push(panels, [row(20)], 100);
    expect(panels.map((p) => p.shown)).toEqual([3, 1]);
    // 前の帯の次の目的地も、もう隠さない
    expect(heldDestination(panels)).toBeNull();
    panels = push(panels, [row(30)], 200);
    expect(panels).toHaveLength(MAX_PANELS);
    expect(panels.map((p) => p.key)).toEqual(['20', '30']);
    expect(pushPanel(panels, { rows: [], changes: [], lastLogId: 40 }, 300, full)).toBe(panels);
  });

  it('押すと残りをすぐに見せ、×で閉じ、指すのをやめたら少しだけ残す', () => {
    let panels = push([], arrival, 0);
    panels = revealPanels(panels, 50, full, '10');
    expect(panels[0].shown).toBe(3);
    expect(panels[0].dueAt).toBe(50 + holdDuration(3, full));
    const closing = advancePanels(panels, panels[0].dueAt - 10, full);
    expect(resumePanels(closing, panels[0].dueAt - 10)[0].dueAt).toBe(
      panels[0].dueAt - 10 + RESUME_MS,
    );
    expect(dismissPanel(panels, '10')).toEqual([]);
  });
});

describe('結果の帯と関連する表示', () => {
  it('帯は見せている行だけを描き、前の帯を小さく表示する', () => {
    const start = setupState();
    let after = ok(
      movePlayer({ ...start, currentDestinationStationId: 'riverside' }, '0', 'riverside'),
    );
    after = ok(resolveDestinationArrival(after, '0', () => 0));
    const rows = rowsOf(start, after);
    let panels = push([], rows, 0);
    let html = renderToStaticMarkup(
      createElement(ResultFeed, {
        panels,
        players: after.players,
        onReveal: () => {},
        onDismiss: () => {},
        onPause: () => {},
        onOpenLog: () => {},
      }),
    );
    expect(html).toContain('data-milestone="arrival"');
    expect(html).toContain('すべて表示');
    expect(html).toContain('目的地到着');
    expect(html).toContain('data-guide="conductor"');
    expect(html).toContain('data-expression="happy"');
    expect(html).toContain(`+${start.currentDestinationReward.toLocaleString()}G`);
    expect(html).not.toContain('次の目的地');
    expect(html).toContain('ほかに1件');

    panels = push(panels, [row(99, { title: '新しい結果' })], 10);
    html = renderToStaticMarkup(
      createElement(ResultFeed, {
        panels,
        players: after.players,
        onReveal: () => {},
        onDismiss: () => {},
        onPause: () => {},
        onOpenLog: () => {},
      }),
    );
    expect(html.match(/result-panel--compact/g)).toHaveLength(1);
    expect(html).not.toContain('data-guide');
    expect(html).toContain('次の目的地');
    expect(html).toContain('新しい結果');
    expect(html).toContain('ログで見る');
  });

  it('プレイヤー表示は、直前の操作で動いた現金を順位の札の位置に出す', () => {
    const G = setupState();
    const html = renderToStaticMarkup(
      createElement(PlayerSummary, {
        G,
        currentPlayerId: '0',
        changes: [
          { playerId: '0', cash: 2000, netWorth: 2000 },
          { playerId: '1', cash: 0, netWorth: -600 },
        ],
        changeKey: '1',
      }),
    );
    expect(html).toContain('+2,000G');
    expect(html).toContain('総資産 −600G');
    expect(html).not.toContain('rank-badge');
    expect(html).toContain('player-card--changed');
  });

  it('次の目的地を見せている間は、ヘッダーの目的地の札を「次の目的地」として光らせる', () => {
    const props = {
      scenarioName: 'エコノポリス',
      gameLengthYears: 3,
      year: 1,
      month: 4,
      remainingMonths: 36,
      turnNumber: 1,
      gameOver: false,
      destinationReward: 450,
      destinationName: 'ハーバー',
      onFocusDestination: () => {},
      onOpenLog: () => {},
      motionLevel: 'full' as const,
      onMotionChange: () => {},
      onExit: () => {},
    };
    expect(renderToStaticMarkup(createElement(GameHeader, props))).not.toContain(
      'destination-chip--new',
    );
    const html = renderToStaticMarkup(
      createElement(GameHeader, { ...props, destinationJustChanged: true }),
    );
    expect(html).toContain('destination-chip--new');
    expect(html).toContain('次の目的地');
  });

  it('盤面の強調は到着した目的地に「目的地到着」、次の目的地に「次の目的地」の札を付ける', () => {
    const station = setupState().map.stations.find((s) => s.id === 'harbor')!;
    const goal = renderToStaticMarkup(
      createElement(
        'svg',
        null,
        createElement(MapHighlight, {
          highlight: { key: '1', stationId: 'harbor', tone: 'goal', playerId: '0' },
          station,
          markScale: 1,
        }),
      ),
    );
    expect(goal).toContain('map-highlight--goal');
    expect(goal).toContain('目的地到着');
    expect(goal).toContain('map-highlight-rays');
    const next = renderToStaticMarkup(
      createElement(
        'svg',
        null,
        createElement(MapHighlight, {
          highlight: { key: '2', stationId: 'harbor', tone: 'next' },
          station,
          markScale: 1,
        }),
      ),
    );
    expect(next).toContain('次の目的地');
    expect(next).not.toContain('map-highlight-rays');
  });
});
