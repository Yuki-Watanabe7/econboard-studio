import { describe, expect, it } from 'vitest';
import {
  allowsTurnaround,
  applyDiceRoll,
  getReachableStations,
  movePlayer,
  rollDice,
  rollMultipleDice,
} from '../rules/movement';
import { sampleMap } from '../sampleData';
import { graphMap, lineMap, setupState, triangleMap } from './testUtils';

describe('rollDice', () => {
  it('乱数が最小のとき 1 を返す', () => {
    expect(rollDice(() => 0)).toBe(1);
  });

  it('乱数が最大のとき 6 を返す', () => {
    expect(rollDice(() => 0.9999)).toBe(6);
  });

  it('面数を指定できる', () => {
    expect(rollDice(() => 0.9999, 8)).toBe(8);
  });
});

describe('rollMultipleDice', () => {
  it('指定した個数のサイコロを振り、個々の出目と合計を返す', () => {
    const values = [0.4, 0.75]; // rollDice: 3, 5
    let i = 0;
    const result = rollMultipleDice(() => values[i++], 2);
    expect(result.rolls).toEqual([3, 5]);
    expect(result.total).toBe(8);
  });

  it('1個のときは通常のサイコロと同じ', () => {
    const result = rollMultipleDice(() => 0, 1);
    expect(result.rolls).toEqual([1]);
    expect(result.total).toBe(1);
  });
});

describe('applyDiceRoll', () => {
  it('合計歩数から到達可能駅を計算し、turnStage を awaitingDestination にする', () => {
    const state = setupState();
    const result = applyDiceRoll(state, '0', 2, () => 0); // 1 + 1 = 2

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.lastDiceRolls).toEqual([1, 1]);
    expect(result.state.lastDiceRoll).toBe(2);
    expect(result.state.turnStage).toBe('awaitingDestination');
    expect(result.state.reachableStationIds).toEqual(getReachableStations(sampleMap, 'central', 2));
  });

  it('個々の出目と合計をログに残す', () => {
    const values = [0.4, 0.75]; // 3, 5
    let i = 0;
    const state = setupState();
    const result = applyDiceRoll(state, '0', 2, () => values[i++]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.logs.at(-1)?.message).toContain('3 + 5 = 8');
  });

  it('存在しないプレイヤーは失敗する', () => {
    const state = setupState();
    const result = applyDiceRoll(state, '9', 2, () => 0);
    expect(result.ok).toBe(false);
  });
});

describe('getReachableStations', () => {
  it('1歩なら隣接駅に到達できる', () => {
    expect(getReachableStations(lineMap, 'A', 1)).toEqual(['B']);
  });

  it('直線マップで2歩なら2つ先の駅だけに到達する(すぐ引き返せない)', () => {
    // A → B → A は「直前の駅へ引き返す」移動なので許可されない
    expect(getReachableStations(lineMap, 'A', 2)).toEqual(['C']);
  });

  it('行き止まりでは折り返せない(終点の隣で出目2なら、終点で折り返して出発駅に戻れない)', () => {
    // B → A(行き止まり)→ B は折り返しなので選べず、B → C → D だけ
    expect(getReachableStations(lineMap, 'B', 2)).toEqual(['D']);
  });

  it('行き止まりより先まで出目が余る枝は選べない', () => {
    // 分岐駅 J から支線 J-X(行き止まり)と本線 J-K1-K2 に分かれる。S から3歩では支線の先に進めない
    const fork = graphMap(
      ['S', 'J', 'X', 'K1', 'K2'],
      [
        ['S', 'J'],
        ['J', 'X'],
        ['J', 'K1'],
        ['K1', 'K2'],
      ],
    );
    expect(getReachableStations(fork, 'S', 3)).toEqual(['K2']);
  });

  it('行き止まりにちょうど止まる出目なら、行き止まりに止まれる', () => {
    expect(getReachableStations(lineMap, 'B', 1)).toEqual(['A', 'C']);
    expect(getReachableStations(lineMap, 'A', 3)).toEqual(['D']);
  });

  it('周回路を回って出発駅に戻れる', () => {
    expect(getReachableStations(triangleMap, 'A', 2)).toEqual(['B', 'C']);
    expect(getReachableStations(triangleMap, 'A', 3)).toEqual(['A']);
    expect(getReachableStations(triangleMap, 'A', 6)).toEqual(['A']);
  });

  it('手番の初めの1歩は、前の手番に来た方向へも進める', () => {
    // C → D と来て D で止まった次の手番は、来た方向の C へ進める
    expect(getReachableStations(lineMap, 'D', 1)).toEqual(['C']);
    expect(getReachableStations(lineMap, 'D', 3)).toEqual(['A']);
  });

  it('どの経路でも出目ちょうどに進めないときだけ、その移動に限り行き止まりで折り返せる', () => {
    // C から3歩: C→D(行き止まり)と C→B→A(行き止まり)のどちらも出目が余るので、折り返しを認める
    expect(allowsTurnaround(lineMap, 'C', 3)).toBe(true);
    expect(getReachableStations(lineMap, 'C', 3)).toEqual(['B']);
    expect(allowsTurnaround(lineMap, 'A', 4)).toBe(true);
    expect(getReachableStations(lineMap, 'A', 4)).toEqual(['C']);
    // 折り返さずに進める経路が1つでもあれば認めない
    expect(allowsTurnaround(lineMap, 'B', 2)).toBe(false);
    expect(allowsTurnaround(triangleMap, 'A', 18)).toBe(false);
    expect(allowsTurnaround(lineMap, 'C', 0)).toBe(false);
  });

  it('0歩なら現在駅を返す', () => {
    expect(getReachableStations(lineMap, 'B', 0)).toEqual(['B']);
  });

  it('サンプルマップのセントラルから1歩で3方向に分岐できる', () => {
    expect(getReachableStations(sampleMap, 'central', 1)).toEqual([
      'market-street',
      'riverside',
      'university',
    ]);
  });
});

describe('movePlayer', () => {
  it('プレイヤーの現在駅を更新し、ログを残す', () => {
    const state = setupState();
    const result = movePlayer(state, '0', 'harbor');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const player = result.state.players.find((p) => p.id === '0');
    expect(player?.currentStationId).toBe('harbor');
    expect(result.state.logs.at(-1)?.message).toContain('ハーバー');
  });

  it('存在しない駅への移動は失敗する', () => {
    const state = setupState();
    const result = movePlayer(state, '0', 'no-such-station');
    expect(result.ok).toBe(false);
  });

  it('存在しないプレイヤーの移動は失敗する', () => {
    const state = setupState();
    const result = movePlayer(state, '9', 'harbor');
    expect(result.ok).toBe(false);
  });
});
