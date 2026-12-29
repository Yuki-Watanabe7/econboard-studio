import { describe, expect, it } from 'vitest';
import {
  determineDestinationReward,
  calculateDestinationReward,
  resolveDestinationArrival,
  selectDestinationStation,
} from '../rules/destination';
import { createInitialState, START_STATION_ID } from '../initialState';
import { sampleMap } from '../sampleData';
import type { GameState } from '../types';
import { distancesToDestination, getReachableStations, movePlayer } from '../rules/movement';
import { buildArrivalPreview } from '../rules/preview';
import { getGameScenario } from '../scenarios';
import { graphMap, lineMap, setupState } from './testUtils';

/** プレイヤー0 を現在の目的地へ移動させた直後の状態を作る */
function arriveAtDestination(state: GameState = setupState()): GameState {
  const moved = movePlayer(state, '0', state.currentDestinationStationId);
  if (!moved.ok) throw new Error(moved.reason);
  return moved.state;
}

describe('selectDestinationStation', () => {
  it('駅が存在しなければ null を返す', () => {
    expect(selectDestinationStation([], () => 0)).toBeNull();
  });

  it('除外指定した駅は選ばれない', () => {
    const excluded = sampleMap.stations.map((s) => s.id).slice(1);
    const selected = selectDestinationStation(sampleMap.stations, () => 0.5, excluded);
    expect(selected).toBe(sampleMap.stations[0].id);
  });

  it('すべての駅を除外すると null を返す', () => {
    const allIds = sampleMap.stations.map((s) => s.id);
    expect(selectDestinationStation(sampleMap.stations, () => 0, allIds)).toBeNull();
  });

  it('乱数を固定すると抽選結果を再現できる', () => {
    const first = selectDestinationStation(sampleMap.stations, () => 0.7);
    const second = selectDestinationStation(sampleMap.stations, () => 0.7);
    expect(first).toBe(second);
  });

  it('乱数が最小のとき先頭候補、最大のとき末尾候補を選ぶ', () => {
    expect(selectDestinationStation(sampleMap.stations, () => 0)).toBe(sampleMap.stations[0].id);
    expect(selectDestinationStation(sampleMap.stations, () => 0.9999)).toBe(
      sampleMap.stations.at(-1)?.id,
    );
  });
});

describe('createInitialState(目的地)', () => {
  it('初期状態で目的地が設定されており、実在する駅を指す', () => {
    const state = setupState();
    const station = state.map.stations.find((s) => s.id === state.currentDestinationStationId);
    expect(station).toBeDefined();
  });

  it('スタート駅は最初の目的地に選ばれない', () => {
    // 乱数を全域で走査しても常にスタート駅以外が選ばれる
    for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
      const state = createInitialState(2, {}, () => r);
      expect(state.currentDestinationStationId).not.toBe(START_STATION_ID);
    }
  });

  it('最初の目的地のログが残る', () => {
    const state = setupState();
    const log = state.logs.find((l) => l.type === 'destination');
    expect(log?.message).toContain('最初の目的地');
  });
});

describe('目的地までの最短歩数', () => {
  it('座標や駅の並びを使わず、分岐とループを含む接続を数える', () => {
    const map = graphMap(
      ['A', 'B', 'C', 'D', 'E'],
      [
        ['A', 'B'],
        ['B', 'C'],
        ['C', 'D'],
        ['A', 'C'],
      ],
    );
    expect(distancesToDestination(map, 'D')).toEqual(
      new Map([
        ['D', 0],
        ['C', 1],
        ['B', 2],
        ['A', 2],
      ]),
    );
    expect(distancesToDestination(map, 'missing').size).toBe(0);
  });

  it('最短1歩でも出目2で行き止まりの目的地には止まれない。別の候補では遠ざかる', () => {
    const state = setupState();
    state.map = lineMap;
    state.currentDestinationStationId = 'A';
    state.players[0].currentStationId = 'B';
    expect(getReachableStations(state.map, 'B', 2)).toEqual(['D']);
    expect(buildArrivalPreview(state, '0', 'D')).toMatchObject({
      remainingSteps: 3,
      stepsCloser: -2,
      destinationReward: 0,
    });
    expect(buildArrivalPreview(state, '0', 'A')).toMatchObject({
      remainingSteps: 0,
      stepsCloser: 1,
      destinationReward: state.currentDestinationReward,
    });
  });

  it('近づく候補と、周回して同じ駅に戻る候補を区別する', () => {
    const state = setupState();
    state.map = graphMap(
      ['A', 'B', 'C', 'D'],
      [
        ['A', 'B'],
        ['B', 'C'],
        ['C', 'A'],
        ['C', 'D'],
      ],
    );
    state.players[0].currentStationId = 'A';
    state.currentDestinationStationId = 'D';
    expect(getReachableStations(state.map, 'A', 3)).toContain('A');
    expect(buildArrivalPreview(state, '0', 'A')).toMatchObject({
      remainingSteps: 2,
      stepsCloser: 0,
    });
    expect(buildArrivalPreview(state, '0', 'C')).toMatchObject({
      remainingSteps: 1,
      stepsCloser: 1,
    });
  });
});

describe('calculateDestinationReward', () => {
  it('初回抽選は開始駅からの最短歩数で決まり、誰が取りに行っても同額', () => {
    const state = setupState();
    expect(state.currentDestinationReward).toBe(300);
    expect(calculateDestinationReward(state, '0')).toBe(300);
    expect(calculateDestinationReward(state, '1')).toBe(300);
    expect(state.logs.find((log) => log.type === 'destination')?.message).toContain(
      '先着報酬 300G',
    );
  });

  it('最寄りの現役プレイヤーを基準に、シナリオの上限を適用する', () => {
    const state = setupState();
    const scenario = { map: lineMap, destinationReward: { base: 500, perStep: 100, maxSteps: 2 } };
    const [far, near] = state.players;
    far.currentStationId = 'A';
    near.currentStationId = 'C';
    expect(determineDestinationReward(scenario, state.players, 'D')).toBe(600);
    near.currentStationId = 'D';
    expect(determineDestinationReward(scenario, state.players, 'D')).toBe(500);
    near.status.bankrupt = true;
    expect(determineDestinationReward(scenario, state.players, 'D')).toBe(700);
  });

  it('迂回しても抽選時の金額を支払い、次の抽選時だけ報酬を更新する', () => {
    const start = setupState();
    const distances = distancesToDestination(start.map, start.currentDestinationStationId);
    const far = start.map.stations.find((s) => distances.get(s.id)! > 1)!;
    const detour = movePlayer(start, '0', far.id);
    if (!detour.ok) throw new Error(detour.reason);
    expect(calculateDestinationReward(detour.state, '0')).toBe(start.currentDestinationReward);
    const arrived = arriveAtDestination(detour.state);
    expect(arrived.currentDestinationReward).toBe(start.currentDestinationReward);
    const result = resolveDestinationArrival(arrived, '0', () => 0.99);
    if (!result.ok) throw new Error(result.reason);
    const next = result.state;
    expect(next.players[0].cash - start.players[0].cash).toBe(start.currentDestinationReward);
    expect(next.currentDestinationReward).toBe(
      determineDestinationReward(
        getGameScenario(next),
        next.players,
        next.currentDestinationStationId,
      ),
    );
    expect(next.logs.at(-1)?.detail).toMatchObject({
      kind: 'destinationChanged',
      reward: next.currentDestinationReward,
    });
    expect(resolveDestinationArrival(next, '0', () => 0)).toEqual({ ok: true, state: next });
  });

  it('別の駒の駅が次に選ばれたら基本額に戻り、そこにいるだけでは支払わない', () => {
    const arrived = arriveAtDestination();
    const result = resolveDestinationArrival(arrived, '0', () => 0);
    if (!result.ok) throw new Error(result.reason);
    const next = result.state;
    expect(next.currentDestinationStationId).toBe(next.players[1].currentStationId);
    expect(next.currentDestinationReward).toBe(200);
    expect(next.players[1].cash).toBe(arrived.players[1].cash);
    expect(next.logs.filter((log) => log.detail?.kind === 'destinationReached')).toHaveLength(1);
  });

  it('存在しないプレイヤーには 0 を返す', () => {
    expect(calculateDestinationReward(setupState(), '9')).toBe(0);
  });
});

describe('resolveDestinationArrival', () => {
  it('目的地以外の駅に到着しても何も起きない', () => {
    const state = setupState();
    // スタート駅は目的地ではない(初期抽選で除外される)
    const result = resolveDestinationArrival(state, '0', () => 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0].cash).toBe(state.players[0].cash);
    expect(result.state.currentDestinationStationId).toBe(state.currentDestinationStationId);
    expect(result.state.logs).toHaveLength(state.logs.length);
  });

  it('目的地に到着すると現金が増え、総資産が再計算される', () => {
    const state = arriveAtDestination();
    const result = resolveDestinationArrival(state, '0', () => 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const player = result.state.players[0];
    expect(player.cash).toBe(state.players[0].cash + state.currentDestinationReward);
    expect(player.netWorth).toBe(player.cash); // 物件未所有なので総資産 = 現金
  });

  it('目的地に到着すると到着ログが残る', () => {
    const state = arriveAtDestination();
    const result = resolveDestinationArrival(state, '0', () => 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const arrivalLog = result.state.logs.find(
      (l) => l.type === 'destination' && l.message.includes('到着'),
    );
    expect(arrivalLog?.message).toContain(`${state.currentDestinationReward.toLocaleString()}G`);
    expect(arrivalLog?.playerId).toBe('0');
  });

  it('到着後に次の目的地が抽選され、直前と同じ駅は選ばれない', () => {
    const state = arriveAtDestination();
    const previousDestination = state.currentDestinationStationId;

    // 乱数を全域で走査しても直前の目的地は選ばれない
    for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
      const result = resolveDestinationArrival(state, '0', () => r);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.currentDestinationStationId).not.toBe(previousDestination);
      const nextLog = result.state.logs.at(-1);
      expect(nextLog?.type).toBe('destination');
      expect(nextLog?.message).toContain('次の目的地');
    }
  });

  it('乱数を固定すると次の目的地の抽選を再現できる', () => {
    const state = arriveAtDestination();
    const first = resolveDestinationArrival(state, '0', () => 0.6);
    const second = resolveDestinationArrival(state, '0', () => 0.6);

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.state.currentDestinationStationId).toBe(second.state.currentDestinationStationId);
  });

  it('ゲーム終了後は目的地処理が発生しない', () => {
    const state: GameState = { ...arriveAtDestination(), gameOver: true };
    const result = resolveDestinationArrival(state, '0', () => 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state).toBe(state);
  });

  it('存在しないプレイヤーの到着解決は失敗する', () => {
    const result = resolveDestinationArrival(setupState(), '9', () => 0);
    expect(result.ok).toBe(false);
  });
});
