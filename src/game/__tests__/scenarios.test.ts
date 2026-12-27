import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DebugPanel } from '../../components/DebugPanel';
import { EconBoardGame } from '../game';
import { createInitialState, type InitialStateOptions } from '../initialState';
import { getGameScenario, getScenario } from '../scenarios';
import { scenarioSchema, type ScenarioGeography } from '../schema';
import type { GameState } from '../types';
import { testScenario } from './scenarioFixture';

// テストだけで定義一覧に追加し、登録・検証・選択は実際のゲームと同じ入口を通す。
vi.mock('../data/scenarios', async (importOriginal) => {
  const catalog = await importOriginal<typeof import('../data/scenarios')>();
  const { testScenario } = await import('./scenarioFixture');
  return { ...catalog, scenarioDefinitions: [...catalog.scenarioDefinitions, testScenario] };
});

function startGame(options: InitialStateOptions) {
  return Client<GameState>({
    game: {
      ...EconBoardGame,
      seed: 'scenario-test',
      setup: (ctx) => EconBoardGame.setup!(ctx, options),
    },
    numPlayers: 2,
  });
}

describe('シナリオ選択', () => {
  it('省略時はエコノポリスを明示した場合と同じ状態になる', () => {
    const state = createInitialState(2);
    expect(state).toEqual(createInitialState(2, { scenarioId: 'econopolis' }));
    expect(state.players[0].currentStationId).toBe('central');
    expect(state.map.id).toBe('econopolis');
  });

  it('選択した初期データと注入した乱数を使い、所有者・価格をプレイ間で共有しない', () => {
    const options = {
      scenarioId: testScenario.id,
      gameLengthYears: 1,
      startingItemIds: ['double-dice'],
    };
    const first = createInitialState(2, options, () => 0);
    const second = createInitialState(2, options, () => 0.99);
    expect(first.scenarioId).toBe(testScenario.id);
    expect(first.map).toEqual(testScenario.map);
    expect(first.properties).toEqual(testScenario.properties);
    expect(first.currentDestinationStationId).toBe('quay');
    expect(second.currentDestinationStationId).toBe('market');
    expect(first.gameLengthYears).toBe(1);
    for (const player of first.players) {
      expect(player.currentStationId).toBe('port');
      expect(player.inventory.map((item) => item.itemId)).toEqual(['double-dice']);
    }
    first.properties[0].ownerPlayerId = '0';
    first.properties[0].price = 777;
    expect(second.properties[0]).toMatchObject({ ownerPlayerId: null, price: 300 });
    expect(getScenario(testScenario.id).properties).toEqual(second.properties);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });

  it('設定したシナリオのイベントが通常の到着時に発生し、同じシードで再現できる', () => {
    function play() {
      const client = startGame({
        scenarioId: testScenario.id,
        gameLengthYears: 1,
        startingItemIds: [],
      });
      const visited = new Set<string>();
      const initial = client.getState()!.G;
      expect(initial.scenarioId).toBe(testScenario.id);
      expect(initial.gameLengthYears).toBe(1);
      expect(initial.players[0].inventory).toEqual([]);
      for (let i = 0; i < 18 && visited.size < 2; i++) {
        client.moves.rollAndMove();
        const before = client.getState()!.G;
        const next =
          before.reachableStationIds.find((id) => id !== 'port' && !visited.has(id)) ??
          before.reachableStationIds[0];
        client.moves.moveTo(next);
        const after = client.getState()!.G;
        expect(after.turnStage).toBe('arrived');
        expect(['port', 'quay', 'market']).toContain(after.currentDestinationStationId);
        if (next === 'quay') {
          expect(after.economicState.activeModifiers.at(-1)?.sourceEventId).toBe('port-growth');
          expect(after.logs.at(-1)?.message).toContain('港の繁栄');
          visited.add(next);
        }
        if (next === 'market') {
          expect(after.logs.at(-1)?.message).toContain('入港料');
          visited.add(next);
        }
        client.moves.endTurn();
      }
      expect(visited.size).toBe(2);
      return client.getState()!.G;
    }
    expect(play()).toEqual(play());
  });

  it('手動発火は選んだシナリオの両種のイベントだけを受け付ける', () => {
    const client = startGame({ scenarioId: testScenario.id });
    const before = client.getState()!.G;
    client.moves.triggerEconomicEvent('ev-bayside-boom');
    client.moves.triggerCashEvent('cash-windfall');
    expect(client.getState()!.G).toEqual(before);
    client.moves.triggerEconomicEvent('port-growth');
    client.moves.triggerCashEvent('port-fee');
    const after = client.getState()!.G;
    expect(after.economicState.activeModifiers.map((m) => m.sourceEventId)).toEqual([
      'port-growth',
    ]);
    expect(after.players[0].cash).toBe(before.players[0].cash - 37);
  });

  it('開発用パネルには選んだシナリオのイベントボタンだけを表示する', () => {
    const panel = renderToStaticMarkup(
      createElement(DebugPanel, {
        G: createInitialState(2, { scenarioId: testScenario.id }),
        onTriggerEvent: vi.fn(),
        onTriggerCashEvent: vi.fn(),
        onForceBankruptcy: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(panel).toContain('港の繁栄');
    expect(panel).toContain('入港料');
    expect(panel).not.toContain('ベイサイド好況');
    expect(panel).not.toContain('地方税');
  });

  it('未知の ID は拒否し、選択機能導入前のエコノポリスだけは識別する', () => {
    expect(() => startGame({ scenarioId: 'unknown' })).toThrow('unknown');
    expect(() => createInitialState(2, { scenarioId: '' })).toThrow('シナリオ ID');
    const legacy = { map: createInitialState(2).map };
    expect(getGameScenario(legacy).id).toBe('econopolis');
    expect(() => getGameScenario({ ...legacy, map: testScenario.map })).toThrow();
    expect(() => getGameScenario({ ...legacy, scenarioId: 'unknown' })).toThrow('unknown');
  });
});

describe('シナリオの参照検証', () => {
  it('開始駅、経済イベントの地域、物件の参照を選択したマップ内で検証する', () => {
    const invalid = structuredClone(testScenario);
    invalid.startStationId = 'central';
    invalid.economicEvents[0].effects[0].target.id = 'bayside';
    invalid.properties[0].stationId = 'foreign';
    const result = scenarioSchema.safeParse(invalid);
    expect(result.error?.message).toContain('central');
    expect(result.error?.message).toContain('bayside');
    expect(result.error?.message).toContain('foreign');
  });

  it('複数の実在駅を同じマスに対応させ、路線・乗換から参照する駅の誤りを検出する', () => {
    const geography: ScenarioGeography = {
      stations: [
        { id: 'west', name: '西港', gameStationId: 'port', source: '資料A' },
        { id: 'east', name: '東港', gameStationId: 'port', source: '資料B' },
      ],
      lineSections: [
        { lineId: 'one', stops: [{ stationId: 'west', stationNumber: 'L1' }], source: '資料A' },
      ],
      transfers: [{ fromStationId: 'west', toStationId: 'east', source: '資料B' }],
    };
    expect(scenarioSchema.parse({ ...testScenario, geography }).geography).toEqual(geography);
    geography.stations[1].gameStationId = 'wrong-square';
    geography.lineSections[0].stops[0].stationId = 'wrong-stop';
    geography.transfers[0].toStationId = 'wrong-transfer';
    const result = scenarioSchema.safeParse({ ...testScenario, geography });
    for (const id of ['wrong-square', 'wrong-stop', 'wrong-transfer']) {
      expect(result.error?.message).toContain(id);
    }
  });
});
