import { describe, expect, it } from 'vitest';
import { Client } from 'boardgame.io/client';
import { INVALID_MOVE } from 'boardgame.io/core';
import { EconBoardGame } from '../game';
import type { InitialStateOptions } from '../initialState';
import { sampleItems, shopOffers } from '../data/items';
import { createInitialState } from '../initialState';
import { declareBankruptcy } from '../rules/bankruptcy';
import { updatePlayer } from '../rules/helpers';
import { applyDiceRoll } from '../rules/movement';
import { finalizeGame } from '../rules/settlement';
import {
  checkTradeProposal,
  describeUsableTimings,
  getPropertyActions,
  getShopActions,
  getTradeActions,
  getTurnActions,
  type TurnActions,
} from '../rules/turnActions';
import type { GameState } from '../types';
import { giveProperty } from './testUtils';

const ALL_ITEMS = ['grant-cash-small', 'double-dice', 'reroll-dice'];

function createClient(seed = 'turn-actions', options: InitialStateOptions = {}, numPlayers = 2) {
  return Client<GameState>({
    game: {
      ...EconBoardGame,
      seed,
      setup: (ctx) => EconBoardGame.setup!(ctx, { startingItemIds: ALL_ITEMS, ...options }),
    },
    numPlayers,
  });
}

type GameClient = ReturnType<typeof createClient>;

function itemAvailability(actions: TurnActions, itemId: string) {
  return actions.items.find((i) => i.definition.id === itemId)!.availability;
}

function instanceOf(G: GameState, itemId: string): string {
  return G.players
    .find((p) => p.id === G.currentPlayerId)!
    .inventory.find((i) => i.itemId === itemId)!.instanceId;
}

/**
 * 判定で「できない」とされた操作を実際に送り、どれも受け付けられない(状態が変わらない)ことを確かめる。
 * 手番の操作部はこの判定でボタンを無効にするため、判定と move の受け付け条件がずれていないことの確認になる。
 */
function expectUnavailableMovesRejected(client: GameClient) {
  const G = client.getState()!.G;
  const actions = getTurnActions(G, sampleItems);
  const attempts: [boolean, () => void][] = [
    [actions.roll.available, () => client.moves.rollAndMove()],
    [actions.move.available, () => client.moves.moveTo(G.map.stations[0].id)],
    [actions.endTurn.available, () => client.moves.endTurn()],
    ...actions.items.map(
      (i) =>
        [i.availability.available, () => client.moves.useItem(i.instanceId)] as [
          boolean,
          () => void,
        ],
    ),
  ];
  for (const [available, attempt] of attempts) {
    if (available) continue;
    attempt();
    expect(client.getState()!.G).toEqual(G);
  }
}

describe('手番の操作の判定(getTurnActions)', () => {
  it('手番開始: サイコロと「振る前」のアイテムだけが使え、移動・ターン終了・振り直しは理由付きで使えない', () => {
    const G = createInitialState(2, { startingItemIds: ALL_ITEMS });
    const actions = getTurnActions(G, sampleItems);
    expect(actions.playerId).toBe('0');
    expect(actions.roll).toEqual({ available: true });
    expect(actions.move).toEqual({
      available: false,
      reason: 'サイコロを振ると、行き先を選べます',
    });
    expect(actions.endTurn).toEqual({
      available: false,
      reason: 'サイコロを振って移動してから、ターンを終了できます',
    });
    expect(itemAvailability(actions, 'double-dice')).toEqual({ available: true });
    expect(itemAvailability(actions, 'grant-cash-small')).toEqual({ available: true });
    expect(itemAvailability(actions, 'reroll-dice')).toEqual({
      available: false,
      reason: 'サイコロを振った後、行き先を選ぶ前に使えます',
    });
  });

  it('行き先選択: 移動と振り直しが使え、もう一度振る・ターン終了はできない', () => {
    const G0 = createInitialState(2, { startingItemIds: ALL_ITEMS });
    const rolled = applyDiceRoll(G0, '0', 1, () => 0.5);
    if (!rolled.ok) throw new Error(rolled.reason);
    const actions = getTurnActions(rolled.state, sampleItems);
    expect(actions.move).toEqual({ available: true });
    expect(actions.roll).toEqual({
      available: false,
      reason: 'このターンはもう振りました。行き先を選んでください',
    });
    expect(actions.endTurn).toEqual({
      available: false,
      reason: '行き先に移動してから、ターンを終了できます',
    });
    expect(itemAvailability(actions, 'reroll-dice')).toEqual({ available: true });
    expect(itemAvailability(actions, 'double-dice')).toEqual({
      available: false,
      reason: 'サイコロを振る前に使えます',
    });
  });

  it('到着後: ターン終了だけが使える', () => {
    const G: GameState = { ...createInitialState(2), turnStage: 'arrived' };
    const actions = getTurnActions(G, sampleItems);
    expect(actions.endTurn).toEqual({ available: true });
    expect(actions.roll).toEqual({ available: false, reason: 'このターンはもう移動しました' });
    expect(actions.move).toEqual({ available: false, reason: 'このターンはもう移動しました' });
  });

  it('ゲーム終了後・破産者はどの操作もできず、その理由を示す', () => {
    const over = getTurnActions(finalizeGame(createInitialState(2)), sampleItems);
    for (const a of [
      over.roll,
      over.move,
      over.endTurn,
      ...over.items.map((i) => i.availability),
    ]) {
      expect(a).toEqual({ available: false, reason: 'ゲームは終了しました' });
    }
    // 2人プレイで1人が破産するとゲームが終わるため、3人で確かめる
    const bankrupt = declareBankruptcy(createInitialState(3), '0');
    if (!bankrupt.ok) throw new Error(bankrupt.reason);
    const actions = getTurnActions(bankrupt.state, sampleItems);
    expect(actions.roll).toEqual({ available: false, reason: 'プレイヤー1は破産しています' });
    expect(actions.endTurn).toEqual({ available: false, reason: 'プレイヤー1は破産しています' });
  });

  it('到着時の支払いなどで手番の途中に破産したら、ターン終了だけはできて次のプレイヤーへ進める', () => {
    const client = createClient('bankrupt-on-arrival', {}, 3);
    client.moves.rollAndMove();
    client.moves.moveTo(client.getState()!.G.reachableStationIds[0]);
    // 到着時の支払いで破産したのと同じ状態(3人なのでゲームは続く)
    client.moves.forceBankruptcy('0');
    const G = client.getState()!.G;
    expect(G.gameOver).toBe(false);
    expect(G.turnStage).toBe('arrived');
    const actions = getTurnActions(G, sampleItems);
    expect(actions.endTurn).toEqual({ available: true });
    expect(actions.roll).toEqual({ available: false, reason: 'プレイヤー1は破産しています' });
    for (const item of actions.items) {
      expect(item.availability).toEqual({
        available: false,
        reason: 'プレイヤー1は破産しています',
      });
    }
    expectUnavailableMovesRejected(client);
    client.moves.endTurn();
    expect(client.getState()!.ctx.currentPlayer).toBe('1');
    expect(client.getState()!.G.turnStage).toBe('idle');
  });

  it('使えるタイミングの説明は複数のタイミングを並べる', () => {
    expect(describeUsableTimings({ usableTimings: ['beforeRoll', 'afterArrival'] })).toBe(
      'サイコロを振る前・駅に到着した後に使えます',
    );
  });

  it('判定で使えない操作は、実際の move でもすべて受け付けられない(通常・複数サイコロ・振り直し)', () => {
    const client = createClient();
    // 手番開始 → ダブルダイス → 振り直し → 移動 → ターン終了
    expectUnavailableMovesRejected(client);
    client.moves.useItem(instanceOf(client.getState()!.G, 'double-dice'));
    expect(client.getState()!.G.lastDiceRolls).toHaveLength(2);
    expectUnavailableMovesRejected(client);
    client.moves.useItem(instanceOf(client.getState()!.G, 'reroll-dice'));
    expect(client.getState()!.G.lastDiceRolls).toHaveLength(2);
    expectUnavailableMovesRejected(client);
    client.moves.moveTo(client.getState()!.G.reachableStationIds[0]);
    expect(client.getState()!.G.turnStage).toBe('arrived');
    expectUnavailableMovesRejected(client);
    client.moves.endTurn();
    // 次の手番(通常のサイコロ)
    expect(client.getState()!.ctx.currentPlayer).toBe('1');
    expectUnavailableMovesRejected(client);
    client.moves.rollAndMove();
    expect(client.getState()!.G.lastDiceRolls).toHaveLength(1);
    expectUnavailableMovesRejected(client);
  });
});

describe('連打・重複操作と再プレイ', () => {
  it('同じ操作を続けて送っても2回目は受け付けられず、手番が余計に進まない', () => {
    const client = createClient();
    client.moves.rollAndMove();
    const rolled = client.getState()!.G;
    client.moves.rollAndMove();
    expect(client.getState()!.G).toEqual(rolled);

    client.moves.moveTo(rolled.reachableStationIds[0]);
    const arrived = client.getState()!.G;
    client.moves.moveTo(rolled.reachableStationIds[0]);
    expect(client.getState()!.G).toEqual(arrived);

    client.moves.endTurn();
    const next = client.getState()!;
    client.moves.endTurn();
    expect(client.getState()!.ctx.currentPlayer).toBe('1');
    expect(client.getState()!.G).toEqual(next.G);
    expect(client.getState()!.G.turnNumber).toBe(2);
  });

  it('振った回数は通常・複数サイコロ・振り直しのたびに1つ増え、出目が同じ振り直しでも区別できる', () => {
    const client = createClient();
    expect(client.getState()!.G.diceRollCount).toBe(0);
    client.moves.useItem(instanceOf(client.getState()!.G, 'double-dice'));
    expect(client.getState()!.G.diceRollCount).toBe(1);
    client.moves.useItem(instanceOf(client.getState()!.G, 'reroll-dice'));
    expect(client.getState()!.G.diceRollCount).toBe(2);
    client.moves.moveTo(client.getState()!.G.reachableStationIds[0]);
    client.moves.endTurn();
    expect(client.getState()!.G.diceRollCount).toBe(2);
    client.moves.rollAndMove();
    expect(client.getState()!.G.diceRollCount).toBe(3);
  });

  it('同じシードで同じ操作をすれば、同じ出目と同じ展開になる', () => {
    const play = () => {
      const client = createClient('replay-seed');
      for (let turn = 0; turn < 6; turn += 1) {
        const G = client.getState()!.G;
        const dice = G.players
          .find((p) => p.id === G.currentPlayerId)!
          .inventory.find((i) => i.itemId === 'double-dice');
        if (dice) client.moves.useItem(dice.instanceId);
        else client.moves.rollAndMove();
        const reroll = client
          .getState()!
          .G.players.find((p) => p.id === G.currentPlayerId)!
          .inventory.find((i) => i.itemId === 'reroll-dice');
        if (reroll) client.moves.useItem(reroll.instanceId);
        client.moves.moveTo(client.getState()!.G.reachableStationIds.at(-1)!);
        client.moves.endTurn();
      }
      return client.getState()!.G;
    };
    const first = play();
    // 6手番の各1回 + 初期配布の振り直し2回(途中のアイテムマスで入手した分はさらに増える)
    expect(first.diceRollCount).toBeGreaterThanOrEqual(8);
    expect(play()).toEqual(first);
  });
});

/**
 * move を boardgame.io の Client を通さずに直接呼ぶ(任意の状態で受け付けられるかを確かめるため)。
 * 受け付けられなければ INVALID_MOVE を返す。
 */
function runMove(name: string, G: GameState, ...args: unknown[]): GameState | typeof INVALID_MOVE {
  const move = EconBoardGame.moves![name] as (context: unknown, ...a: unknown[]) => unknown;
  return move(
    {
      G,
      ctx: { playOrderPos: 0, numPlayers: G.players.length, currentPlayer: G.currentPlayerId },
      random: { Number: () => 0.5 },
      events: { endTurn: () => {} },
    },
    ...args,
  ) as GameState | typeof INVALID_MOVE;
}

const BAKERY = 'prop-central-bakery'; // 1200G
const DEPARTMENT = 'prop-central-department'; // 4000G
const HOTEL = 'prop-central-hotel'; // 6000G

function withCash(G: GameState, playerId: string, cash: number): GameState {
  return updatePlayer(G, playerId, (p) => ({ ...p, cash }));
}

describe('物件の購入の判定(getPropertyActions)', () => {
  it('到着する前は、どの物件も「到着した手番で購入できます」として買えない', () => {
    const G = createInitialState(2, { startingItemIds: [] });
    const actions = getPropertyActions(G);
    expect(actions.stationId).toBe('central');
    expect(actions.properties.map((p) => p.propertyId)).toEqual([BAKERY, DEPARTMENT, HOTEL]);
    for (const p of actions.properties) {
      expect(p.outlook).toBe('affordable');
      expect(p.availability).toEqual({
        available: false,
        reason: 'この駅に到着した手番で購入できます',
      });
    }
  });

  it('到着後: 買える・資金不足(不足額)・自分が所有・他人が所有を区別し、理由を示す', () => {
    let G: GameState = { ...createInitialState(2, { startingItemIds: [] }), turnStage: 'arrived' };
    G = giveProperty(G, '1', HOTEL);
    G = withCash(G, '0', 3000);
    const [bakery, department, hotel] = getPropertyActions(G).properties;
    expect(bakery).toMatchObject({ outlook: 'affordable', availability: { available: true } });
    expect(department).toMatchObject({
      outlook: 'short',
      shortfall: 1000,
      availability: { available: false, reason: '現金が1,000G足りません' },
    });
    expect(hotel).toMatchObject({
      outlook: 'ownedByOther',
      availability: { available: false, reason: 'プレイヤー2が所有しています' },
    });

    const bought = getPropertyActions(giveProperty(G, '0', BAKERY)).properties[0];
    expect(bought).toMatchObject({
      outlook: 'ownedBySelf',
      availability: { available: false, reason: 'すでに所有しています' },
    });
  });

  it('判定は実際の buyProperty の受け付けと一致する(手番の段階・所有者・現金・ゲーム終了・破産)', () => {
    const base: GameState = createInitialState(3, { startingItemIds: [] });
    const bankrupt = declareBankruptcy({ ...base, turnStage: 'arrived' }, '0');
    if (!bankrupt.ok) throw new Error(bankrupt.reason);
    const states: GameState[] = [
      base,
      { ...base, turnStage: 'arrived' },
      withCash(giveProperty({ ...base, turnStage: 'arrived' }, '1', HOTEL), '0', 3000),
      giveProperty({ ...base, turnStage: 'arrived' }, '0', BAKERY),
      finalizeGame({ ...base, turnStage: 'arrived' }),
      bankrupt.state,
    ];
    for (const G of states) {
      for (const p of getPropertyActions(G).properties) {
        const result = runMove('buyProperty', G, p.propertyId);
        expect(result !== INVALID_MOVE, `${p.propertyId}: ${JSON.stringify(p.availability)}`).toBe(
          p.availability.available,
        );
      }
    }
  });
});

describe('ショップの判定(getShopActions)', () => {
  const atShop = (G: GameState): GameState =>
    updatePlayer(G, '0', (p) => ({ ...p, currentStationId: 'mountain-gate' }));

  it('ショップマスにいなければ null', () => {
    expect(getShopActions(createInitialState(2), sampleItems, shopOffers)).toBeNull();
  });

  it('到着後: 品ごとに買える・現金が足りない(不足額)を示し、所持上限ではすべて買えない', () => {
    const G = withCash(
      atShop({ ...createInitialState(2, { startingItemIds: [] }), turnStage: 'arrived' }),
      '0',
      600,
    );
    const shop = getShopActions(G, sampleItems, shopOffers)!;
    expect(shop.stationId).toBe('mountain-gate');
    expect(shop.inventoryFull).toBe(false);
    const byId = new Map(shop.offers.map((o) => [o.offer.itemId, o]));
    expect(byId.get('double-dice')!.availability).toEqual({ available: true });
    expect(byId.get('grant-cash-small')).toMatchObject({
      shortfall: 100,
      availability: { available: false, reason: '現金が100G足りません' },
    });

    const full = atShop({
      ...createInitialState(2, { startingItemIds: ['double-dice', 'double-dice', 'reroll-dice'] }),
      turnStage: 'arrived',
    });
    const fullShop = getShopActions(full, sampleItems, shopOffers)!;
    expect(fullShop.inventoryFull).toBe(true);
    for (const o of fullShop.offers) {
      expect(o.availability).toEqual({
        available: false,
        reason: '所持上限(3個)に達しています',
      });
    }
  });

  it('判定は実際の buyShopItem の受け付けと一致する', () => {
    const base = atShop(createInitialState(2, { startingItemIds: [] }));
    const states: GameState[] = [
      base,
      { ...base, turnStage: 'arrived' },
      withCash({ ...base, turnStage: 'arrived' }, '0', 450),
      atShop({
        ...createInitialState(2, {
          startingItemIds: ['double-dice', 'double-dice', 'reroll-dice'],
        }),
        turnStage: 'arrived',
      }),
      finalizeGame({ ...base, turnStage: 'arrived' }),
    ];
    for (const G of states) {
      for (const o of getShopActions(G, sampleItems, shopOffers)!.offers) {
        const result = runMove('buyShopItem', G, o.offer.itemId);
        expect(
          result !== INVALID_MOVE,
          `${o.offer.itemId}: ${JSON.stringify(o.availability)}`,
        ).toBe(o.availability.available);
      }
    }
  });
});

describe('トレードの判定(getTradeActions / checkTradeProposal)', () => {
  const buyOut = (offeredCash: number) => ({
    toPlayerId: '1',
    offeredCash,
    requestedCash: 0,
    offeredPropertyIds: [],
    requestedPropertyIds: [HOTEL],
  });
  const withHotel = () => giveProperty(createInitialState(2, { startingItemIds: [] }), '1', HOTEL);

  it('提案の中身を送る前に検査し、所持金を超える額・端数・空の提案は理由を示す', () => {
    const G = withHotel();
    expect(getTradeActions(G)).toEqual({ propose: { available: true }, pending: null });
    expect(checkTradeProposal(G, buyOut(7000))).toEqual({ available: true });
    expect(checkTradeProposal(G, buyOut(20000))).toEqual({
      available: false,
      reason: '提示額が所持金を超えています',
    });
    expect(checkTradeProposal(G, buyOut(100.5))).toEqual({
      available: false,
      reason: '金額は0以上の整数で入力してください',
    });
    expect(checkTradeProposal(G, { ...buyOut(0), requestedPropertyIds: [] })).toEqual({
      available: false,
      reason: '買い取りたい物件か金額を選んでください',
    });
    for (const input of [buyOut(7000), buyOut(20000), buyOut(100.5)]) {
      const result = runMove('createTradeOffer', G, input);
      expect(result !== INVALID_MOVE).toBe(checkTradeProposal(G, input).available);
    }
  });

  it('未解決の提案があれば新しく提案できず、受諾・拒否と残りの手番数を示す', () => {
    const proposed = runMove('createTradeOffer', withHotel(), buyOut(7000));
    if (proposed === INVALID_MOVE) throw new Error('提案できない');
    const trade = getTradeActions(proposed);
    expect(trade.propose.available).toBe(false);
    expect(trade.pending).toMatchObject({
      offer: { fromPlayerId: '0', toPlayerId: '1', offeredCash: 7000 },
      // 2人プレイで手番1に提案 → 手番1〜3の間有効
      turnsLeft: 3,
      accept: { available: true },
      reject: { available: true },
    });
    expect(runMove('acceptTradeOffer', proposed, trade.pending!.offer.id)).not.toBe(INVALID_MOVE);
  });

  it('提案の後に所持金や持ち主が変わって受諾できなくなったら、その理由を示し、受諾は受け付けられない', () => {
    const proposed = runMove('createTradeOffer', withHotel(), buyOut(7000));
    if (proposed === INVALID_MOVE) throw new Error('提案できない');
    const poorer = withCash(proposed, '0', 5000);
    const trade = getTradeActions(poorer);
    expect(trade.pending!.accept).toEqual({
      available: false,
      reason: '提案した側の現金が、提示額に足りなくなっています',
    });
    expect(trade.pending!.reject).toEqual({ available: true });
    expect(runMove('acceptTradeOffer', poorer, trade.pending!.offer.id)).toBe(INVALID_MOVE);
    expect(runMove('rejectTradeOffer', poorer, trade.pending!.offer.id)).not.toBe(INVALID_MOVE);
  });

  it('ゲーム終了後は提案も受諾もできない', () => {
    const over = getTradeActions(finalizeGame(withHotel()));
    expect(over.propose).toEqual({ available: false, reason: 'ゲームは終了しました' });
  });
});
