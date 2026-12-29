import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EconBoardGame } from '../../game/game';
import {
  findMovePath,
  findMovePaths,
  getReachableStations,
  isLegalMovePath,
} from '../../game/rules/movement';
import { getScenario } from '../../game/scenarios';
import { toInitialStateOptions, DEFAULT_GAME_SETUP } from '../../game/setup';
import type { GameMap, GameState, RouteEdge } from '../../game/types';
import { buildRouteModel, type RouteModel } from '../map/routeModel';
import {
  LINE_CHANGE_COST,
  buildEdgeLineIndex,
  buildTravelLegs,
  travelStepCost,
} from '../map/travel';
import { easeViewToward, followView, isVisible } from '../map/viewport';
import { MapStage } from '../MapStage';
import { RouteSummary } from '../MovePanel';
import { getScenarioAppearance } from '../scenery';
import {
  completedSteps,
  detectTravel,
  pointOnPath,
  splitPath,
  travelKey,
  travelProgress,
  travelTiming,
} from '../turn/travel';

/** テスト用: 駅 ID・座標・接続からマップを作る */
function graph(stations: [string, number, number][], pairs: [string, string][]): GameMap {
  return {
    id: 'graph',
    name: 'テスト用マップ',
    regions: [{ id: 'r', name: '地域' }],
    stations: stations.map(([id, x, y]) => ({
      id,
      name: `${id}駅`,
      regionId: 'r',
      stationType: 'normal' as const,
      position: { x, y },
      connectedStationIds: [],
      propertyIds: [],
    })),
    edges: pairs.map(([a, b]) => ({ id: `${a}-${b}`, fromStationId: a, toStationId: b })),
  };
}

/** テスト用: 路線の描画情報のうち、経路の読み取りに使う部分(接続ごとの路線と徒歩乗換)だけを作る */
function lineModel(
  map: GameMap,
  lines: Record<string, string[]>,
  walks: string[] = [],
): RouteModel {
  const segments = Object.entries(lines).flatMap(([lineId, edgeIds]) =>
    edgeIds.map((edgeId) => ({
      key: `${lineId}:${edgeId}`,
      lineId,
      edgeId,
      from: { x: 0, y: 0 },
      to: { x: 0, y: 0 },
      offset: 0,
    })),
  );
  const walkEdges: RouteEdge[] = map.edges.filter((e) => walks.includes(e.id));
  return { segments, walkEdges } as unknown as RouteModel;
}

/**
 * 四角形 A-B-C-D。A→B→C は X 線だけで進め、A→D→C は Y 線から X 線へ乗り換える。
 * 接続は A-D を先に並べ、探索順だけなら乗換のある経路が先に見つかるようにしてある。C-E は徒歩乗換。
 */
const square = graph(
  [
    ['A', 0, 0],
    ['B', 100, 0],
    ['C', 100, 100],
    ['D', 0, 100],
    ['E', 200, 100],
  ],
  [
    ['A', 'D'],
    ['D', 'C'],
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'E'],
  ],
);
const squareModel = lineModel(square, { X: ['A-B', 'B-C', 'D-C'], Y: ['A-D'] }, ['C-E']);

function startClient(scenarioId: string, seed: string) {
  const options = toInitialStateOptions({ ...DEFAULT_GAME_SETUP, scenarioId, numPlayers: 2 });
  return Client<GameState>({
    game: { ...EconBoardGame, seed, setup: (ctx) => EconBoardGame.setup!(ctx, options) },
    numPlayers: 2,
  });
}

describe('経路の好み(路線を乗り換えず、まっすぐ進む経路を代表にする)', () => {
  it('同じ駅へ着く経路が複数あれば、乗換のない経路を選ぶ', () => {
    // 好みを渡さなければ探索順で先に見つかる経路(乗換あり)になる
    expect(findMovePath(square, 'A', 'C', 2)).toEqual(['A', 'D', 'C']);
    const stepCost = travelStepCost(square, squareModel);
    expect(findMovePath(square, 'A', 'C', 2, { stepCost })).toEqual(['A', 'B', 'C']);
    expect(stepCost('A', 'D', 'C')).toBeGreaterThanOrEqual(LINE_CHANGE_COST);
    expect(stepCost(null, 'A', 'B')).toBe(0);
  });

  it('路線のないマップでは、まっすぐ進むほど選びやすい', () => {
    const plain = lineModel(square, {});
    const stepCost = travelStepCost(square, plain);
    const straight = graph(
      [
        ['P', 0, 0],
        ['Q', 10, 0],
        ['R', 20, 0],
        ['S', 10, 10],
      ],
      [
        ['P', 'Q'],
        ['Q', 'R'],
        ['Q', 'S'],
      ],
    );
    const cost = travelStepCost(straight, lineModel(straight, {}));
    expect(cost('P', 'Q', 'R')).toBeCloseTo(0);
    expect(cost('P', 'Q', 'S')).toBeGreaterThan(0);
    expect(stepCost('A', 'B', 'C')).toBeLessThan(LINE_CHANGE_COST);
  });

  it('好みを使っても、着ける駅の集合と経路の合法性は移動ルールのまま(東京地下鉄・1〜18歩)', () => {
    const scenario = getScenario('tokyo-subway');
    const appearance = getScenarioAppearance(scenario.id);
    const model = buildRouteModel(
      scenario.map,
      scenario.geography,
      appearance.lineStyles,
      appearance.lineStubs,
    );
    const stepCost = travelStepCost(scenario.map, model);
    const index = buildEdgeLineIndex(scenario.map, model);
    for (let steps = 1; steps <= 18; steps += 1) {
      const paths = findMovePaths(scenario.map, scenario.startStationId, steps, { stepCost });
      expect([...paths.keys()]).toEqual(
        getReachableStations(scenario.map, scenario.startStationId, steps),
      );
      for (const [to, path] of paths) {
        expect(path).toHaveLength(steps + 1);
        expect(path.at(-1)).toBe(to);
        expect(isLegalMovePath(scenario.map, path)).toBe(true);
        // 区間に分けても経路の駅の並びは変わらず、路線の区間はその路線が通る接続だけでできている
        const legs = buildTravelLegs(path, index);
        expect([legs[0].stationIds[0], ...legs.flatMap((l) => l.stationIds.slice(1))]).toEqual(
          path,
        );
        for (const leg of legs) {
          for (let i = 1; i < leg.stationIds.length; i += 1) {
            const [a, b] = [leg.stationIds[i - 1], leg.stationIds[i]];
            if (leg.kind === 'line') expect(index.linesOf(a, b)).toContain(leg.lineId);
            if (leg.kind === 'walk') expect(index.isWalk(a, b)).toBe(true);
          }
        }
      }
    }
  });
});

describe('経路の区間(同じ路線で進む区間ごと)', () => {
  it('路線が続く間は1区間にまとめ、乗換・徒歩で区間を分ける', () => {
    const index = buildEdgeLineIndex(square, squareModel);
    expect(buildTravelLegs(['A', 'B', 'C', 'E'], index)).toEqual([
      { kind: 'line', lineId: 'X', stationIds: ['A', 'B', 'C'] },
      { kind: 'walk', lineId: null, stationIds: ['C', 'E'] },
    ]);
    expect(buildTravelLegs(['A', 'D', 'C'], index)).toEqual([
      { kind: 'line', lineId: 'Y', stationIds: ['A', 'D'] },
      { kind: 'line', lineId: 'X', stationIds: ['D', 'C'] },
    ]);
    expect(buildTravelLegs(['A'], index)).toEqual([]);
  });

  it('路線のないマップ(エコノポリス)は1つの区間になる', () => {
    const scenario = getScenario('econopolis');
    const model = buildRouteModel(scenario.map);
    const index = buildEdgeLineIndex(scenario.map, model);
    const path = findMovePath(scenario.map, scenario.startStationId, 'harbor', 3);
    expect(path).not.toBeNull();
    const legs = buildTravelLegs(path!, index);
    expect(legs).toEqual([{ kind: 'plain', lineId: null, stationIds: path }]);
  });

  it('選んだ候補までの経路を、路線の札と駅名で示す', () => {
    const scenario = getScenario('tokyo-subway');
    const appearance = getScenarioAppearance(scenario.id);
    const model = buildRouteModel(
      scenario.map,
      scenario.geography,
      appearance.lineStyles,
      appearance.lineStubs,
    );
    const stepCost = travelStepCost(scenario.map, model);
    const [to, path] = [
      ...findMovePaths(scenario.map, scenario.startStationId, 4, { stepCost }),
    ][0];
    const G = { map: scenario.map } as GameState;
    const html = renderToStaticMarkup(createElement(RouteSummary, { path, G, routeModel: model }));
    const name = (id: string) => scenario.map.stations.find((s) => s.id === id)!.name;
    expect(html).toContain('4駅先');
    expect(html).toContain(
      `aria-label="${name(scenario.startStationId)}から${name(to)}までの経路"`,
    );
    for (const id of path) expect(html).toContain(name(id));
    expect(html).toContain('class="line-chip"');
  });
});

describe('移動の演出の長さと進み具合', () => {
  it('短い移動は1駅ずつ、長い移動は1駅あたりを縮めてテンポを保つ。演出なしは 0', () => {
    expect(travelTiming('full', 1).stepMs).toBe(420);
    expect(travelTiming('full', 6).moveMs).toBe(420 * 6);
    const long = travelTiming('full', 18);
    expect(long.stepMs).toBeLessThan(420);
    expect(long.totalMs).toBeLessThanOrEqual(5000);
    expect(travelTiming('short', 18).totalMs).toBeLessThan(long.totalMs);
    expect(travelTiming('short', 4).stepMs).toBeLessThan(travelTiming('full', 4).stepMs);
    expect(travelTiming('off', 6).totalMs).toBe(0);
    expect(travelTiming('full', 0).totalMs).toBe(0);
    // どの歩数でも1駅あたりは見分けられる長さを保ち、移動全体は上限の目安(4.2秒)に収まる
    for (let steps = 1; steps <= 18; steps += 1) {
      const timing = travelTiming('full', steps);
      expect(timing.stepMs).toBeGreaterThanOrEqual(190);
      expect(timing.stepMs).toBeLessThanOrEqual(420);
      expect(timing.moveMs).toBeLessThanOrEqual(4200 + steps);
    }
  });

  it('進み具合は時間とともに増え、1駅分の時間ごとにちょうど次の駅に着き、最後は到着駅で止まる', () => {
    const steps = 7;
    const timing = travelTiming('full', steps);
    let previous = -1;
    for (let t = 0; t <= timing.totalMs + 200; t += 13) {
      const p = travelProgress(t, timing, steps);
      expect(p).toBeGreaterThanOrEqual(previous);
      expect(p).toBeLessThanOrEqual(steps);
      previous = p;
    }
    expect(travelProgress(-50, timing, steps)).toBe(0);
    for (let k = 0; k <= steps; k += 1) {
      expect(travelProgress(k * timing.stepMs, timing, steps)).toBeCloseTo(k);
      expect(completedSteps(travelProgress(k * timing.stepMs, timing, steps), steps)).toBe(k);
    }
    expect(travelProgress(timing.totalMs, timing, steps)).toBe(steps);
    expect(completedSteps(2.5, steps)).toBe(2);
    expect(completedSteps(99, steps)).toBe(steps);
  });

  it('経路の上の位置と向き。途中の駅では駅の位置、区間の途中では2駅の間', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ];
    expect(pointOnPath(points, 0).point).toEqual({ x: 0, y: 0 });
    expect(pointOnPath(points, 0.5)).toEqual({
      point: { x: 50, y: 0 },
      heading: { x: 1, y: 0 },
      segment: 0,
    });
    expect(pointOnPath(points, 1).point).toEqual({ x: 100, y: 0 });
    expect(pointOnPath(points, 1.5).heading).toEqual({ x: 0, y: 1 });
    expect(pointOnPath(points, 2).point).toEqual({ x: 100, y: 50 });
    expect(pointOnPath(points, 9).point).toEqual({ x: 100, y: 50 });
    expect(splitPath(points, 1.5)).toEqual({
      passed: [points[0], points[1], { x: 100, y: 25 }],
      ahead: [{ x: 100, y: 25 }, points[2]],
    });
  });
});

describe('移動の演出を始めるきっかけ(ゲームの状態の変化から読み取る)', () => {
  for (const scenarioId of ['econopolis', 'tokyo-subway']) {
    it(`${scenarioId}: moveTo の前後だけを移動とみなし、経路は出目の歩数ちょうどで着いた駅に終わる`, () => {
      const client = startClient(scenarioId, `travel-${scenarioId}`);
      const scenario = getScenario(scenarioId);
      const appearance = getScenarioAppearance(scenarioId);
      const model = buildRouteModel(
        scenario.map,
        scenario.geography,
        appearance.lineStyles,
        appearance.lineStubs,
      );
      const stepCost = travelStepCost(scenario.map, model);
      for (let turn = 0; turn < 8; turn += 1) {
        const idle = client.getState()!.G;
        client.moves.rollAndMove();
        const rolled = client.getState()!.G;
        expect(detectTravel(idle, rolled)).toBeNull();

        // 候補のうち最後の駅へ(出発駅に戻る候補も含め、どの候補でも経路を復元できる)
        const from = rolled.players.find((p) => p.id === rolled.currentPlayerId)!.currentStationId;
        const target = rolled.reachableStationIds.at(-1)!;
        const previewed = findMovePaths(rolled.map, from, rolled.lastDiceRoll!, { stepCost }).get(
          target,
        );
        client.moves.moveTo(target);
        const arrived = client.getState()!.G;
        const move = detectTravel(rolled, arrived);
        expect(move).toEqual({
          playerId: rolled.currentPlayerId,
          fromStationId: from,
          toStationId: target,
          steps: rolled.lastDiceRoll,
        });
        const path = findMovePath(
          arrived.map,
          move!.fromStationId,
          move!.toStationId,
          move!.steps,
          {
            stepCost,
          },
        );
        // 演出の経路は下見の経路と同じで、出目の歩数ちょうど・着いた駅で終わる
        expect(path).toEqual(previewed);
        expect(path).toHaveLength(rolled.lastDiceRoll! + 1);
        expect(path!.at(-1)).toBe(
          arrived.players.find((p) => p.id === arrived.currentPlayerId)!.currentStationId,
        );
        expect(isLegalMovePath(arrived.map, path!)).toBe(true);
        expect(travelKey(arrived)).toBe(`${arrived.turnNumber}:${arrived.diceRollCount}`);

        client.moves.endTurn();
        const next = client.getState()!.G;
        expect(detectTravel(arrived, next)).toBeNull();
        expect(detectTravel(next, next)).toBeNull();
      }
    });
  }

  it('同じ状態どうし・振り直し・候補にない駅への変化は移動とみなさない', () => {
    const client = startClient('econopolis', 'travel-guard');
    client.moves.rollAndMove();
    const rolled = client.getState()!.G;
    expect(detectTravel(rolled, rolled)).toBeNull();
    const rerolled: GameState = { ...rolled, diceRollCount: rolled.diceRollCount + 1 };
    expect(detectTravel(rolled, { ...rerolled, turnStage: 'arrived' })).toBeNull();
    const teleported: GameState = {
      ...rolled,
      turnStage: 'arrived',
      players: rolled.players.map((p) =>
        p.id === rolled.currentPlayerId ? { ...p, currentStationId: 'no-such-station' } : p,
      ),
    };
    expect(detectTravel(rolled, teleported)).toBeNull();
  });
});

describe('移動中の駒をカメラで追う', () => {
  const viewport = { width: 1000, height: 600 };
  const view = { cx: 500, cy: 300, scale: 1 };

  it('駒が内側にいる間は動かさず、端に近づいたら内側に収まるところまでだけ動かす', () => {
    expect(followView(view, viewport, { x: 520, y: 280 }, 150)).toBe(view);
    const moved = followView(view, viewport, { x: 980, y: 300 }, 150);
    expect(moved.scale).toBe(1);
    expect(moved.cy).toBe(300);
    expect(isVisible(moved, viewport, { x: 980, y: 300 }, 150 - 1e-6)).toBe(true);
    expect(moved.cx).toBeCloseTo(500 + (980 - (1000 - 150)));
    const up = followView(view, viewport, { x: 500, y: -40 }, 150);
    expect(isVisible(up, viewport, { x: 500, y: -40 }, 150 - 1e-6)).toBe(true);
  });

  it('滑らかに近づける(割合 0 なら動かず、1 なら追いつく)', () => {
    const target = { cx: 700, cy: 100, scale: 1 };
    expect(easeViewToward(view, target, 0)).toEqual(view);
    expect(easeViewToward(view, target, 1)).toEqual(target);
    const half = easeViewToward(view, target, 0.5);
    expect(half.cx).toBeCloseTo(600);
    expect(half.cy).toBeCloseTo(200);
  });
});

describe('盤面の経路の下見と移動中の駒', () => {
  const scenario = getScenario('tokyo-subway');
  const players = [
    {
      id: '0',
      name: 'プレイヤー1',
      cash: 0,
      currentStationId: scenario.startStationId,
      ownedPropertyIds: [],
      netWorth: 0,
      accruedIncomeTwelfths: 0,
      status: { skipNextTurn: false, bankrupt: false },
      inventory: [],
    },
  ];
  const [, path] = [...findMovePaths(scenario.map, scenario.startStationId, 5)].at(-1)!;
  const baseProps = {
    map: scenario.map,
    scenarioId: scenario.id,
    geography: scenario.geography,
    players,
    currentPlayerId: '0',
    reachableStationIds: [] as string[],
    destinationStationId: scenario.startStationId,
    onSelectStation: vi.fn(),
  };

  it('候補を選ぶと、出発駅から候補までの経路を線と各駅の歩数で示し、到着駅に歩数を出す', () => {
    const html = renderToStaticMarkup(
      createElement(MapStage, {
        ...baseProps,
        reachableStationIds: [path.at(-1)!],
        routePreview: { stationIds: path, tentative: false },
      }),
    );
    expect(html).toContain('class="travel-route"');
    expect(html).toContain('class="travel-route-flow"');
    expect(html).toContain('<text y="4.8" text-anchor="middle">5駅</text>');
    for (let i = 1; i < 5; i += 1)
      expect(html).toMatch(new RegExp(`>([0-9・]*\\b)?${i}(・[0-9]+)*</text>`));
    expect(html).not.toContain('travel-bubble');
  });

  it('指しているだけの候補は控えめに描く', () => {
    const html = renderToStaticMarkup(
      createElement(MapStage, {
        ...baseProps,
        reachableStationIds: [path.at(-1)!],
        routePreview: { stationIds: path, tentative: true },
      }),
    );
    expect(html).toContain('class="travel-route travel-route--tentative"');
  });

  it('移動中は駒を駅の台から外して経路の出発点に置き、残りの駅数を吹き出しで示す', () => {
    const html = renderToStaticMarkup(
      createElement(MapStage, {
        ...baseProps,
        travel: { key: '1:1', playerId: '0', path, timing: travelTiming('full', 5) },
      }),
    );
    expect(html).toContain('class="map-piece map-piece--active map-piece--traveling"');
    expect(html).toContain('<text y="2.6" text-anchor="middle">あと5</text>');
    expect(html).toContain('移動中(あと5駅)');
    expect(html).toContain('class="travel-route travel-route--moving"');
    // 台(ホーム)には誰もいないので描かない
    expect(html).not.toContain('class="piece-stand"');
  });
});
