import { describe, expect, it } from 'vitest';
import {
  findMovePath,
  findMovePaths,
  getReachableStations,
  isLegalMovePath,
  type MoveStepCost,
} from '../rules/movement';
import { getScenario } from '../scenarios';
import type { GameMap, StationId } from '../types';
import { graphMap, lineMap, triangleMap } from './testUtils';

/** 四角形 A-B-C-D(向かいの駅へ2通りの経路がある) */
const square = graphMap(
  ['A', 'B', 'C', 'D'],
  [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'D'],
    ['D', 'A'],
  ],
);

/**
 * 分岐駅 J に、行き止まりの支線 J-X1-X2 と、一周4歩の環 J-L1-L2-L3-J がつながる。
 * S から5歩で J に戻る経路は、環を一周するものだけ(支線の端で折り返す経路は移動ルールで認めない)。
 * 支線の接続を先に並べ、折り返しを認めていたら探索順で折り返しの経路が先に見つかるようにしてある。
 */
const spurAndLoop = graphMap(
  ['S', 'J', 'X1', 'X2', 'L1', 'L2', 'L3'],
  [
    ['S', 'J'],
    ['J', 'X1'],
    ['X1', 'X2'],
    ['J', 'L1'],
    ['L1', 'L2'],
    ['L2', 'L3'],
    ['L3', 'J'],
  ],
);

/** 経路が出発駅・到着駅・歩数・移動ルールをすべて満たすことを確かめる */
function expectValidPath(
  map: GameMap,
  path: StationId[] | null | undefined,
  from: StationId,
  to: StationId,
  steps: number,
) {
  expect(path).toBeTruthy();
  expect(path!).toHaveLength(steps + 1);
  expect(path![0]).toBe(from);
  expect(path!.at(-1)).toBe(to);
  expect(isLegalMovePath(map, path!)).toBe(true);
}

describe('isLegalMovePath(移動ルールどおりの経路か)', () => {
  it('接続駅へ1歩ずつ進む経路は合法', () => {
    expect(isLegalMovePath(lineMap, ['A', 'B', 'C', 'D'])).toBe(true);
    expect(isLegalMovePath(lineMap, ['B'])).toBe(true);
  });

  it('直前の駅へすぐ引き返す経路は不正。行き止まりで折り返す経路も不正', () => {
    expect(isLegalMovePath(lineMap, ['A', 'B', 'A'])).toBe(false);
    expect(isLegalMovePath(lineMap, ['B', 'A', 'B'])).toBe(false);
    expect(isLegalMovePath(spurAndLoop, ['S', 'J', 'X1', 'X2', 'X1', 'J'])).toBe(false);
  });

  it('周回路を回って出発駅に戻る経路は合法', () => {
    expect(isLegalMovePath(triangleMap, ['A', 'B', 'C', 'A'])).toBe(true);
    expect(isLegalMovePath(spurAndLoop, ['S', 'J', 'L1', 'L2', 'L3', 'J'])).toBe(true);
  });

  it('どの経路でも出目ちょうどに進めない移動に限り、行き止まりで折り返す経路を合法とする', () => {
    // C から3歩は折り返さずには進めない(移動ルールの救済)
    expect(isLegalMovePath(lineMap, ['C', 'D', 'C', 'B'])).toBe(true);
    expect(isLegalMovePath(lineMap, ['C', 'B', 'A', 'B'])).toBe(true);
    // 救済でも、行き止まりでない駅で引き返すのは不正
    expect(isLegalMovePath(lineMap, ['C', 'B', 'C', 'D'])).toBe(false);
  });

  it('接続していない駅へ飛ぶ経路・存在しない駅から始まる経路は不正', () => {
    expect(isLegalMovePath(lineMap, ['A', 'C'])).toBe(false);
    expect(isLegalMovePath(lineMap, ['Z', 'A'])).toBe(false);
    expect(isLegalMovePath(lineMap, [])).toBe(false);
  });
});

describe('findMovePath(指定歩数ちょうどの経路の復元)', () => {
  it('直線では出目の数だけ先の駅まで、途中の駅をすべて通る', () => {
    expect(findMovePath(lineMap, 'A', 'C', 2)).toEqual(['A', 'B', 'C']);
    expect(findMovePath(lineMap, 'A', 'D', 3)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('行き止まりで折り返す経路は復元しない', () => {
    expect(findMovePath(lineMap, 'B', 'B', 2)).toBeNull();
    expect(findMovePath(lineMap, 'B', 'D', 2)).toEqual(['B', 'C', 'D']);
  });

  it('どの経路でも出目ちょうどに進めないときは、行き止まりで折り返す経路を復元する', () => {
    // C → B の3歩は「C→D→C→B」と「C→B→A→B」のどちらも折り返しを1回含む合法な経路
    const path = findMovePath(lineMap, 'C', 'B', 3);
    expectValidPath(lineMap, path, 'C', 'B', 3);
    expect([
      ['C', 'D', 'C', 'B'],
      ['C', 'B', 'A', 'B'],
    ]).toContainEqual(path);
  });

  it('周回路を回って出発駅に戻る経路を復元する', () => {
    const path = findMovePath(triangleMap, 'A', 'A', 3);
    expectValidPath(triangleMap, path, 'A', 'A', 3);
    expect([
      ['A', 'B', 'C', 'A'],
      ['A', 'C', 'B', 'A'],
    ]).toContainEqual(path);
  });

  it('その歩数で着けない駅・存在しない駅は null', () => {
    expect(findMovePath(lineMap, 'A', 'A', 2)).toBeNull();
    expect(findMovePath(lineMap, 'A', 'D', 2)).toBeNull();
    expect(findMovePath(lineMap, 'A', 'nowhere', 1)).toBeNull();
  });

  it('0歩なら出発駅だけ', () => {
    expect(findMovePath(lineMap, 'B', 'B', 0)).toEqual(['B']);
    expect(findMovePath(lineMap, 'B', 'C', 0)).toBeNull();
  });

  it('複数の経路があっても、同じ入力なら必ず同じ経路を返す', () => {
    const first = findMovePath(square, 'A', 'C', 2);
    expectValidPath(square, first, 'A', 'C', 2);
    for (let i = 0; i < 5; i += 1) expect(findMovePath(square, 'A', 'C', 2)).toEqual(first);
  });

  it('行き止まりの支線で折り返す経路は使わず、環を一周する経路を復元する', () => {
    expect(getReachableStations(spurAndLoop, 'S', 5)).toContain('J');
    const path = findMovePath(spurAndLoop, 'S', 'J', 5);
    expectValidPath(spurAndLoop, path, 'S', 'J', 5);
    expect(path).toEqual(['S', 'J', 'L1', 'L2', 'L3', 'J']);
  });

  it('経路の好み(stepCost)で代表の経路を選び分ける。合法でない経路は選ばない', () => {
    const avoid =
      (station: StationId): MoveStepCost =>
      (_prev, _current, next) =>
        next === station ? 5 : 0;
    expect(findMovePath(square, 'A', 'C', 2, { stepCost: avoid('B') })).toEqual(['A', 'D', 'C']);
    expect(findMovePath(square, 'A', 'C', 2, { stepCost: avoid('D') })).toEqual(['A', 'B', 'C']);
    // 好みでは合法かどうかは変わらない(直線で引き返す経路は選ばれない)
    const preferBack: MoveStepCost = (prev, _current, next) => (next === prev ? -100 : 0);
    expect(findMovePath(lineMap, 'A', 'C', 2, { stepCost: preferBack })).toEqual(['A', 'B', 'C']);
  });

  it('findMovePath は findMovePaths の代表経路と一致する', () => {
    const paths = findMovePaths(square, 'A', 3);
    for (const [to, path] of paths) expect(findMovePath(square, 'A', to, 3)).toEqual(path);
  });
});

describe('同梱シナリオでの経路の復元(1〜18歩)', () => {
  /** 着ける駅の集合が getReachableStations と一致し、どの経路も合法で出目の歩数ちょうどであること */
  function checkAll(map: GameMap, starts: StationId[]) {
    let checked = 0;
    for (const from of starts) {
      for (let steps = 1; steps <= 18; steps += 1) {
        const paths = findMovePaths(map, from, steps);
        expect([...paths.keys()]).toEqual(getReachableStations(map, from, steps));
        for (const [to, path] of paths) {
          expect(path).toHaveLength(steps + 1);
          expect(path[0]).toBe(from);
          expect(path.at(-1)).toBe(to);
          if (!isLegalMovePath(map, path)) {
            throw new Error(`不正な経路: ${from} → ${to} (${steps}歩): ${path.join(' → ')}`);
          }
          checked += 1;
        }
      }
    }
    return checked;
  }

  it('エコノポリス: すべての駅から', () => {
    const { map } = getScenario('econopolis');
    expect(
      checkAll(
        map,
        map.stations.map((s) => s.id),
      ),
    ).toBeGreaterThan(0);
  });

  it('東京地下鉄: 出発点と、間引いた駅から', () => {
    const scenario = getScenario('tokyo-subway');
    const starts = [
      scenario.startStationId,
      ...scenario.map.stations.filter((_, i) => i % 9 === 0).map((s) => s.id),
    ];
    expect(checkAll(scenario.map, starts)).toBeGreaterThan(1000);
  });
});
