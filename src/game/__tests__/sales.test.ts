import { Client } from 'boardgame.io/client';
import { describe, expect, it } from 'vitest';
import { EconBoardGame } from '../game';
import { createInitialState } from '../initialState';
import { chargePlayer } from '../rules/bankruptcy';
import { applyCashEvent } from '../rules/cashEvents';
import { applyEconomicEvent, recalculateAllNetWorth } from '../rules/economy';
import { updatePlayer } from '../rules/helpers';
import { buildHoldings, salePrice } from '../rules/holdings';
import { buyProperty } from '../rules/property';
import { previewSale, sellProperties } from '../rules/sales';
import { buildFinalRanking, endPlayerTurn } from '../rules/settlement';
import { acceptTradeOffer, createTradeOffer, rejectTradeOffer } from '../rules/trade';
import { getTurnActions } from '../rules/turnActions';
import { sampleEvents, sampleCashEvents } from '../sampleData';
import type { GameState, RuleResult } from '../types';
import { giveProperty, setupState } from './testUtils';

const bakery = 'prop-central-bakery';
const market = 'prop-market-greengrocer';
const department = 'prop-central-department';

function ok(result: RuleResult) {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function portfolio(cash: number) {
  const state = giveProperty(giveProperty(setupState(), '0', bakery), '0', market);
  return recalculateAllNetWorth(
    updatePlayer(state, '0', (p) => ({ ...p, cash, accruedIncomeTwelfths: 125 })),
  );
}

describe('通常売却', () => {
  it('商圏・産業の変化を含む見積もりと、収益・総資産・順位・所有の更新が一致する', () => {
    const state = portfolio(7900);
    const preview = previewSale(state, '0', [bakery])!;
    expect(preview.proceeds).toBe(1080);
    expect(preview.synergyChanges.length).toBeGreaterThan(0);
    expect(preview.annualIncomeAfter).toBe(150);
    expect(state.players[0].cash).toBe(7900);
    const sold = ok(sellProperties(state, '0', [bakery], null));
    const [h] = buildHoldings(sold);
    expect(h.cash).toBe(8980);
    expect(h.netWorth).toBe(preview.netWorthAfter);
    expect(h.annualIncome).toBe(preview.annualIncomeAfter);
    expect(h.expectedPayout).toBe(preview.expectedPayoutAfter);
    expect(sold.players[0].accruedIncomeTwelfths).toBe(125);
    expect(h.rank).toBe(2);
    expect(buildFinalRanking(sold)[0].playerId).toBe('1');
    expect(sold.properties.find((p) => p.id === bakery)?.ownerPlayerId).toBeNull();
    expect(sold.players[0].ownedPropertyIds).toEqual([market]);
    expect(sold.logs.at(-1)?.detail?.kind).toBe('synergy');
    expect(sellProperties(sold, '0', [bakery], null).ok).toBe(false);
  });

  it('他人の物件・重複・移動中・他人の手番・終了後の売却を拒み、到着後は再投資できる', () => {
    const state = giveProperty(portfolio(500), '1', department);
    for (const selection of [[], [bakery, bakery], [bakery, department], ['unknown']]) {
      expect(sellProperties(state, '0', selection, null).ok).toBe(false);
    }
    expect(sellProperties(state, '1', [department], null).ok).toBe(false);
    expect(
      sellProperties({ ...state, turnStage: 'awaitingDestination' }, '0', [market], null).ok,
    ).toBe(false);
    expect(sellProperties({ ...state, gameOver: true }, '0', [market], null).ok).toBe(false);
    const arrived = updatePlayer({ ...state, turnStage: 'arrived' }, '0', (p) => ({
      ...p,
      currentStationId: 'central',
    }));
    expect(buyProperty(arrived, '0', bakery).ok).toBe(false);
    const sold = ok(sellProperties(arrived, '0', [bakery], null));
    const repurchased = ok(buyProperty(sold, '0', bakery));
    expect(repurchased.players[0].cash).toBe(380);
  });

  it('評価額の下落を反映し、上昇時にも売買を繰り返して利益を出せない', () => {
    const state = giveProperty(setupState(), '0', department);
    const slump = sampleEvents.find((e) => e.id === 'ev-retail-slump')!;
    const lower = ok(applyEconomicEvent(state, slump));
    const a = buildHoldings(lower)[0].properties[0];
    expect(a.value).toBe(2800);
    expect(salePrice(a, 'normal')).toBe(2520);
    expect(salePrice(a, 'emergency')).toBe(1960);
    expect(salePrice({ ...a, value: 5000 }, 'normal')).toBe(3600);
    expect(salePrice({ ...a, value: 101 }, 'emergency')).toBe(70);
  });

  it('売却物件が入った提案を取り消し、買い戻しても古い提案は成立しない', () => {
    const state = ok(
      createTradeOffer(portfolio(1200), {
        fromPlayerId: '1',
        toPlayerId: '0',
        offeredCash: 100,
        requestedCash: 0,
        offeredPropertyIds: [],
        requestedPropertyIds: [bakery],
      }),
    );
    const offerId = state.pendingTradeOffer!.id;
    expect(previewSale(state, '0', [market])!.cancelOffer).toBe(false);
    const sold = ok(sellProperties(state, '0', [bakery], null));
    expect(sold.pendingTradeOffer).toBeNull();
    const arrived = updatePlayer({ ...sold, turnStage: 'arrived' }, '0', (p) => ({
      ...p,
      currentStationId: 'central',
    }));
    const repurchased = ok(buyProperty(arrived, '0', bakery));
    expect(acceptTradeOffer(repurchased, offerId).ok).toBe(false);
  });
});

describe('緊急売却', () => {
  it('選択の不足時は変更せず、足りたときだけ複数物件の売却と一括払いを確定する', () => {
    const state = portfolio(100);
    const pending = ok(chargePlayer(state, '0', 1640, '復旧費'));
    const id = pending.pendingPayment!.id;
    expect(pending.players).toEqual(state.players);
    expect(pending.properties).toEqual(state.properties);
    expect(previewSale(pending, '0', [bakery])?.shortfall).toBe(700);
    expect(sellProperties(pending, '0', [bakery], id).ok).toBe(false);
    const ids = [market, bakery];
    for (const wrong of [null, id + 1])
      expect(sellProperties(pending, '0', ids, wrong).ok).toBe(false);
    expect(sellProperties(pending, '1', ids, id).ok).toBe(false);
    const preview = previewSale(pending, '0', ids)!;
    expect(preview.cashAfter).toBe(0);
    const paid = ok(sellProperties(pending, '0', ids, id));
    expect(paid).toEqual(ok(sellProperties(pending, '0', ids, id)));
    expect(paid.pendingPayment).toBeNull();
    expect(paid.players[0].cash).toBe(0);
    expect(paid.players[0].netWorth).toBe(preview.netWorthAfter);
    expect(paid.players[0].status.bankrupt).toBe(false);
    expect(paid.logs.filter((l) => l.detail?.kind === 'cash')).toHaveLength(1);
    expect(sellProperties(paid, '0', ids, id).ok).toBe(false);
    expect(endPlayerTurn(paid, false, () => 0).ok).toBe(true);
  });

  it('保有数で決まった請求額を固定し、保留中の手番・購入・取引・二重請求を止める', () => {
    const state = ok(
      createTradeOffer(portfolio(0), {
        fromPlayerId: '1',
        toPlayerId: '0',
        offeredCash: 2000,
        requestedCash: 0,
        offeredPropertyIds: [],
        requestedPropertyIds: [market],
      }),
    );
    const event = sampleCashEvents.find((e) => e.id === 'cash-maintenance')!;
    const pending = ok(applyCashEvent({ ...state, turnStage: 'arrived' }, '0', event));
    const offer = pending.pendingTradeOffer!;
    expect(pending.pendingPayment?.amount).toBe(600);
    expect(endPlayerTurn(pending, true, () => 0).ok).toBe(false);
    expect(getTurnActions(pending, []).endTurn.available).toBe(false);
    expect(buyProperty(pending, '0', department).ok).toBe(false);
    expect(acceptTradeOffer(pending, offer.id).ok).toBe(false);
    expect(rejectTradeOffer(pending, offer.id).ok).toBe(false);
    expect(applyCashEvent(pending, '0', event).ok).toBe(false);
    expect(chargePlayer(pending, '0', 1, '再請求').ok).toBe(false);
    const paid = ok(sellProperties(pending, '0', [bakery], pending.pendingPayment!.id));
    expect(paid.players[0].cash).toBe(240);
    expect(paid.pendingTradeOffer).toEqual(offer);
    expect(acceptTradeOffer(paid, offer.id).ok).toBe(true);
  });

  it.each(['econopolis', 'tokyo-subway'])(
    '%s で同じ売却額を使って救済可否を判定する',
    (scenarioId) => {
      const base = createInitialState(2, { scenarioId });
      const property = base.properties[0];
      const state = giveProperty(base, '0', property.id);
      const price = Math.floor((property.price * 70) / 100);
      const pending = ok(chargePlayer(state, '0', state.players[0].cash + price, '納税'));
      const next = ok(sellProperties(pending, '0', [property.id], pending.pendingPayment!.id));
      expect(next.players[0].cash).toBe(0);
      expect(next.gameOver).toBe(false);
      const failed = ok(chargePlayer(state, '0', state.players[0].cash + price + 1, '納税'));
      expect(failed.pendingPayment).toBeNull();
      expect(failed.gameOver).toBe(true);
      expect(failed.players[0].status.bankrupt).toBe(true);
    },
  );

  it('ゲーム画面からの操作も請求中は売却だけを受け付け、支払い後は元の段階に戻る', () => {
    const client = Client<GameState>({
      game: {
        ...EconBoardGame,
        setup: () => ({ ...portfolio(200), turnStage: 'arrived' as const }),
      },
      numPlayers: 2,
    });
    client.moves.triggerCashEvent('cash-local-tax');
    const pending = client.getState()!.G;
    const id = pending.pendingPayment!.id;
    client.moves.endTurn();
    client.moves.triggerCashEvent('cash-windfall');
    client.moves.forceBankruptcy('0');
    expect(client.getState()!.G).toEqual(pending);
    client.moves.sellProperties([bakery], id);
    const paid = client.getState()!.G;
    expect(paid.pendingPayment).toBeNull();
    expect(paid.players[0].cash).toBe(40);
    expect(paid.turnStage).toBe('arrived');
    client.moves.endTurn();
    expect(client.getState()!.ctx.currentPlayer).toBe('1');
  });
});
