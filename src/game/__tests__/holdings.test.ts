import { Client } from 'boardgame.io/client';
import { describe, expect, it } from 'vitest';
import { EconBoardGame } from '../game';
import { sampleEvents } from '../data/events';
import { applyEconomicEvent, calculateNetWorth } from '../rules/economy';
import { updateProperty } from '../rules/helpers';
import { appraiseProperty, appraiseStationProperties, buildHoldings } from '../rules/holdings';
import { recalculateAllNetWorth } from '../rules/settlement';
import { getPropertyActions } from '../rules/turnActions';
import { declareBankruptcy } from '../rules/bankruptcy';
import type { GameState } from '../types';
import { giveProperty, setupState } from './testUtils';

const BAKERY = 'prop-central-bakery'; // 飲食・中央(midtown)・1200G・12%
const DEPARTMENT = 'prop-central-department'; // 小売・中央(midtown)・4000G・10%
const HOTEL = 'prop-central-hotel'; // 観光・中央(midtown)・6000G・9%

function eventById(id: string) {
  return sampleEvents.find((e) => e.id === id)!;
}

describe('物件の価格・評価額・収益の内訳(appraiseProperty)', () => {
  it('経済イベントも価格改定もなければ、評価額は価格と、年間収益は基準の収益と等しい', () => {
    const a = appraiseProperty(setupState(), BAKERY)!;
    expect(a.station.id).toBe('central');
    expect(a.price).toBe(1200);
    expect(a.basePrice).toBe(1200);
    expect(a.priceChangeRate).toBe(0);
    expect(a.valueMultiplier).toBe(1);
    expect(a.value).toBe(1200);
    expect(a.yieldMultiplier).toBe(1);
    expect(a.effectiveYieldRate).toBeCloseTo(0.12);
    expect(a.income).toBe(144);
    expect(a.baseIncome).toBe(144);
    expect(a.modifiers).toEqual([]);
  });

  it('経済イベントは価格を変えず、評価額だけ(収益だけ)を倍率で動かし、効いているイベントを示す', () => {
    const slump = applyEconomicEvent(setupState(), eventById('ev-retail-slump'));
    if (!slump.ok) throw new Error(slump.reason);
    const department = appraiseProperty(slump.state, DEPARTMENT)!;
    expect(department.price).toBe(4000);
    expect(department.valueMultiplier).toBeCloseTo(0.7);
    expect(department.value).toBe(2800);
    // 収益率は変わらない(小売不況は評価額だけに効く)
    expect(department.income).toBe(400);
    expect(department.baseIncome).toBe(400);
    expect(department.modifiers.map((m) => m.sourceEventId)).toEqual(['ev-retail-slump']);
    // 対象外の業種には効かない
    expect(appraiseProperty(slump.state, BAKERY)!.modifiers).toEqual([]);
  });

  it('年次の価格改定による価格の変動を、基準価格からの変動率で示す', () => {
    const state = updateProperty(setupState(), HOTEL, (p) => ({ ...p, price: 6600 }));
    const a = appraiseProperty(state, HOTEL)!;
    expect(a.price).toBe(6600);
    expect(a.basePrice).toBe(6000);
    expect(a.priceChangeRate).toBeCloseTo(0.1);
    expect(a.value).toBe(6600);
    expect(a.income).toBe(594);
  });

  it('駅の物件は駅データの順(盤面の所有状況の玉と同じ順)に並べる', () => {
    const state = setupState();
    const station = state.map.stations.find((s) => s.id === 'central')!;
    expect(appraiseStationProperties(state, 'central').map((a) => a.property.id)).toEqual(
      station.propertyIds,
    );
    expect(appraiseStationProperties(state, 'no-such-station')).toEqual([]);
  });
});

describe('保有資産と順位(buildHoldings)', () => {
  it('現金・評価額の合計・総資産・年間収益・順位・首位との差をプレイヤーごとにまとめる', () => {
    let state = setupState(3);
    state = giveProperty(state, '0', BAKERY);
    state = giveProperty(state, '0', HOTEL);
    state = giveProperty(state, '1', DEPARTMENT);
    state = recalculateAllNetWorth(state);
    const slump = applyEconomicEvent(state, eventById('ev-retail-slump'));
    if (!slump.ok) throw new Error(slump.reason);

    const [p0, p1, p2] = buildHoldings(slump.state);
    // 評価額の高い順
    expect(p0.properties.map((a) => a.property.id)).toEqual([HOTEL, BAKERY]);
    expect(p0.propertyValue).toBe(7200);
    expect(p0.netWorth).toBe(17200);
    // 飲食と観光は同じ産業グループ(まちのにぎわい)なので、産業の相乗効果 +10% が収益にだけ効く
    expect(p0.annualIncome).toBe(158 + 594);
    expect(p0.synergyIncome).toBe(158 + 594 - (144 + 540));
    expect(p0.rank).toBe(1);
    expect(p0.gapToLeader).toBe(0);
    // 小売不況でデパートの評価額は 4000 → 2800
    expect(p1.propertyValue).toBe(2800);
    expect(p1.netWorth).toBe(12800);
    expect(p1.rank).toBe(2);
    expect(p1.gapToLeader).toBe(4400);
    expect(p2.properties).toEqual([]);
    expect(p2.rank).toBe(3);
    expect(p2.gapToLeader).toBe(7200);
  });

  it('物件を持たないプレイヤーの評価額と年間収益は 0 で、総資産は現金と等しい', () => {
    const [h] = buildHoldings(setupState());
    expect(h.propertyValue).toBe(0);
    expect(h.annualIncome).toBe(0);
    expect(h.netWorth).toBe(h.cash);
  });

  it('破産者は首位との差を出さず、順位は下位にする', () => {
    const bankrupt = declareBankruptcy(setupState(3), '0');
    if (!bankrupt.ok) throw new Error(bankrupt.reason);
    const holdings = buildHoldings(bankrupt.state);
    expect(holdings[0].bankrupt).toBe(true);
    expect(holdings[0].rank).toBe(3);
    expect(holdings[0].gapToLeader).toBe(0);
  });

  it.each(['econopolis', 'tokyo-subway'])(
    '%s: 通しプレイのどの時点でも、総資産 = 現金 + 未入金収益 + 保有物件の評価額で、盤面の所有状況と保有物件が一致する',
    (scenarioId) => {
      const client = Client<GameState>({
        game: {
          ...EconBoardGame,
          seed: `holdings-${scenarioId}`,
          setup: (ctx) => EconBoardGame.setup!(ctx, { scenarioId, gameLengthYears: 1 }),
        },
        numPlayers: 3,
      });
      const check = () => {
        const G = client.getState()!.G;
        for (const h of buildHoldings(G)) {
          const player = G.players.find((p) => p.id === h.playerId)!;
          expect(h.netWorth).toBe(h.cash + h.accruedIncome + h.propertyValue);
          expect(h.netWorth).toBe(calculateNetWorth(G, player));
          expect(h.properties.map((a) => a.property.id).sort()).toEqual(
            G.properties
              .filter((p) => p.ownerPlayerId === h.playerId)
              .map((p) => p.id)
              .sort(),
          );
        }
      };
      for (let turn = 0; turn < 120 && !client.getState()!.G.gameOver; turn++) {
        client.moves.rollAndMove();
        client.moves.moveTo(client.getState()!.G.reachableStationIds[0]);
        check();
        // 到着した駅で、今買える物件を1件買う(現金を少し残す)
        const G = client.getState()!.G;
        const player = G.players.find((p) => p.id === G.currentPlayerId)!;
        const buyable = getPropertyActions(G).properties.find(
          (p) =>
            p.availability.available &&
            player.cash - G.properties.find((x) => x.id === p.propertyId)!.price >= 3000,
        );
        if (buyable) {
          client.moves.buyProperty(buyable.propertyId);
          check();
        }
        client.moves.endTurn();
        check();
      }
      expect(client.getState()!.G.gameOver).toBe(true);
    },
  );
});
