import { Client } from 'boardgame.io/client';
import { describe, expect, it } from 'vitest';
import { propertyCandidateIds } from '../data/tokyo/scenario';
import { EconBoardGame } from '../game';
import { getScenario } from '../scenarios';
import { getReachableStations } from '../rules/movement';
import { determineDestinationReward, selectDestinationStation } from '../rules/destination';
import type { GameState } from '../types';

const scenario = getScenario('tokyo-subway');
const { map, startStationId } = scenario;
const geography = scenario.geography!;
const byId = new Map(map.stations.map((s) => [s.id, s]));

function distances(origin: string) {
  const results = new Map([[origin, 0]]);
  const queue = [origin];
  for (const id of queue) {
    for (const next of byId.get(id)!.connectedStationIds) {
      if (results.has(next)) continue;
      results.set(next, results.get(id)! + 1);
      queue.push(next);
    }
  }
  return results;
}

describe('東京地下鉄パイロット', () => {
  it('13路線の対象駅番号を保持し、実在駅・マスの双方を漏れなく参照する', () => {
    const counts = new Map<string, Set<string>>();
    for (const { lineId, stops } of geography.lineSections) {
      const codes = counts.get(lineId) ?? new Set<string>();
      stops.forEach((s) => codes.add(s.stationNumber));
      counts.set(lineId, codes);
    }
    expect(Object.fromEntries([...counts].map(([k, v]) => [k, v.size]))).toEqual({
      銀座線: 19,
      丸ノ内線: 28,
      日比谷線: 22,
      東西線: 17,
      千代田線: 20,
      有楽町線: 23,
      半蔵門線: 14,
      南北線: 19,
      副都心線: 15,
      浅草線: 20,
      三田線: 27,
      新宿線: 20,
      大江戸線: 38,
    });
    expect(geography.stations).toHaveLength(235);
    expect(new Set(geography.lineSections.flatMap((l) => l.stops.map((s) => s.stationId)))).toEqual(
      new Set(geography.stations.map((s) => s.id)),
    );
    expect(new Set(geography.stations.map((s) => s.gameStationId))).toEqual(new Set(byId.keys()));
    expect(map.stations).toHaveLength(197);
    expect(map.edges).toHaveLength(253);
    expect(geography.transfers).toHaveLength(46);
    expect(new Set(propertyCandidateIds).size).toBe(68);
    expect(propertyCandidateIds.every((id) => byId.get(id)?.stationType === 'normal')).toBe(true);
    expect(new Set(propertyCandidateIds.map((id) => byId.get(id)!.regionId)).size).toBe(21);
  });

  it('支線・環状部・共用部と徒歩乗換の境界を保つ', () => {
    const adjacent = (id: string) => byId.get(id)!.connectedStationIds;
    expect(new Set(adjacent('Mb05'))).toEqual(new Set(['Mb04', 'M06']));
    expect(new Set(adjacent('E28'))).toEqual(new Set(['E01', 'M08', 'E29']));
    expect(adjacent('T17')).toEqual(['T16']);
    expect(adjacent('S20')).toEqual(['S19']);
    expect(adjacent('Y02')).toEqual(['Y03']);
    expect([...adjacent('N02')].sort()).toEqual(['N01', 'N03']);
    expect(
      geography.stations
        .filter((s) => s.gameStationId === 'C12')
        .map((s) => s.name)
        .sort(),
    ).toEqual(['新御茶ノ水', '淡路町', '小川町'].sort());
    // 丸ノ内線の淡路町 M19 → 御茶ノ水 M20 は別マス間の実在区間。
    expect(adjacent('C12')).toContain('M20');
    expect(adjacent('G10')).not.toContain('A12');
    for (const [a, b] of [
      ['M08', 'E01'],
      ['G05', 'Y16'],
      ['H08', 'Y18'],
      ['H16', 'S08'],
    ]) {
      expect(adjacent(a)).toContain(b);
    }
    for (const station of map.stations) {
      const neighbors = station.connectedStationIds;
      expect(neighbors).not.toContain(station.id);
      expect(new Set(neighbors).size).toBe(neighbors.length);
      for (const n of neighbors) expect(adjacent(n)).toContain(station.id);
    }
    expect(distances(startStationId).size).toBe(map.stations.length);
  });

  it('全マスから出目1〜18で行き先があり、目的地・物件候補・全種別を選べる', () => {
    const candidates = new Set(propertyCandidateIds);
    const openings: number[] = [];
    const totals: number[] = [];
    const timings: number[] = [];
    const shortest: number[] = [];
    const chances: Record<string, number> = {
      物件候補: 0,
      normal: 0,
      event: 0,
      cashEvent: 0,
      item: 0,
      shop: 0,
    };
    let maxDetour = 0;
    for (const s of map.stations) {
      const distance = distances(s.id);
      shortest.push(...[...distance.values()].filter((d) => d > 0));
      for (let roll = 1; roll <= 18; roll++) {
        const before = performance.now();
        const options = getReachableStations(map, s.id, roll);
        timings.push(performance.now() - before);
        expect(options.length).toBeGreaterThan(0);
        totals.push(options.length);
        if (roll <= 6) {
          openings.push(options.length);
          const kinds = new Set(options.map((id) => byId.get(id)!.stationType));
          for (const kind of kinds) chances[kind]++;
          if (options.some((id) => candidates.has(id))) chances.物件候補++;
        }
        for (const id of options) {
          const d = distance.get(id)!;
          if (d > roll || !Number.isFinite(d))
            throw new Error(`出目${roll}で到達不能: ${s.id} → ${id}`);
          maxDetour = Math.max(maxDetour, roll - d);
        }
      }
    }
    // 全197マス × 通常出目6通り。旧配置の物件候補は901通り。
    expect(chances).toEqual({
      物件候補: 1000,
      normal: 1004,
      event: 822,
      cashEvent: 747,
      item: 817,
      shop: 662,
    });
    const lottery = new Set(
      map.stations
        .slice(1)
        .map((_, i) =>
          selectDestinationStation(map.stations, () => (i + 0.5) / (map.stations.length - 1), [
            startStationId,
          ]),
        ),
    );
    expect(lottery).toEqual(new Set([...byId.keys()].filter((id) => id !== startStationId)));

    function distribution(values: number[]) {
      const sorted = [...values].sort((a, b) => a - b);
      return [
        sorted[0],
        sorted[Math.floor((sorted.length - 1) / 2)],
        sorted[Math.ceil(sorted.length * 0.95) - 1],
        sorted.at(-1),
      ];
    }
    console.info(
      '東京マップ実測（最小・中央値・95%点・最大）',
      JSON.stringify({
        通常出目候補数: distribution(openings),
        全出目候補数: distribution(totals),
        通常出目の到達機会: chances,
        通常出目の組数: openings.length,
        最短歩数: distribution(shortest),
        大手町からの最短歩数: distribution(
          [...distances(startStationId).values()].filter((d) => d > 0),
        ),
        大手町の隣駅: byId.get(startStationId)?.connectedStationIds.length,
        最大余分歩数: maxDetour,
        計算ミリ秒: distribution(timings).map((v) => Number(v!.toFixed(3))),
      }),
    );
  }, 30_000);

  it('実ゲームで大手町から分岐を選び、目的地の到着報酬を1回受ける', () => {
    // 最初の出目の候補に目的地を置き、同じシードで実際の moveTo を通す。
    function game(target?: string) {
      return Client<GameState>({
        game: {
          ...EconBoardGame,
          seed: 'tokyo-28',
          setup: (ctx) => {
            const state = EconBoardGame.setup!(ctx, { scenarioId: scenario.id });
            if (!target) return state;
            return {
              ...state,
              currentDestinationStationId: target,
              currentDestinationReward: determineDestinationReward(scenario, state.players, target),
            };
          },
        },
        numPlayers: 2,
      });
    }
    const probe = game();
    probe.moves.rollAndMove();
    const reachable = probe.getState()!.G.reachableStationIds;
    expect(reachable.length).toBeGreaterThan(1);
    const target = reachable.find(
      (id) => id !== startStationId && byId.get(id)!.connectedStationIds.length > 2,
    )!;
    expect(target).toBeDefined();
    const client = game(target);
    client.moves.rollAndMove();
    const reward = client.getState()!.G.currentDestinationReward;
    client.moves.moveTo(target);
    const after = client.getState()!.G;
    expect(after.players[0].currentStationId).toBe(target);
    expect(after.turnStage).toBe('arrived');
    expect(after.currentDestinationStationId).not.toBe(target);
    const arrivals = after.logs.filter((log) => log.detail?.kind === 'destinationReached');
    expect(arrivals).toHaveLength(1);
    expect(arrivals[0].detail).toMatchObject({ stationId: target, playerId: '0', reward });
  });
});
