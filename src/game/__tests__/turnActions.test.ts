import { describe, expect, it } from 'vitest';
import { Client } from 'boardgame.io/client';
import { EconBoardGame } from '../game';
import type { InitialStateOptions } from '../initialState';
import { sampleItems } from '../data/items';
import { createInitialState } from '../initialState';
import { declareBankruptcy } from '../rules/bankruptcy';
import { applyDiceRoll } from '../rules/movement';
import { finalizeGame } from '../rules/settlement';
import { describeUsableTimings, getTurnActions, type TurnActions } from '../rules/turnActions';
import type { GameState } from '../types';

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
