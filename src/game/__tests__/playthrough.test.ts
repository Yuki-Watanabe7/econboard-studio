import { Client } from 'boardgame.io/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GameOverPanel } from '../../components/GameOverPanel';
import { EconBoardGame } from '../game';
import { START_MONTH } from '../initialState';
import { calculatePropertyIncome } from '../rules/economy';
import { findStation } from '../rules/helpers';
import { summarizePlayRecords } from '../rules/playRecord';
import { evaluatePlayerSynergies } from '../rules/synergy';
import { getScenario, listScenarios } from '../scenarios';
import {
  applyQuickPlayPreset,
  countGameMonths,
  DEFAULT_GAME_SETUP,
  GAME_LENGTH_CHOICES,
  toInitialStateOptions,
  type GameSetup,
} from '../setup';
import type { GameState, PlayerId } from '../types';

/**
 * セットアップ画面から始めたゲームを、既存ルールのまま開始から勝敗判定まで進める結合テスト。
 * クライアントの組み立ては App.tsx の createGameClient と同じ(React を除く)。
 * 自動プレイの結果はルールの配線確認であり、人間の試遊(所要時間・面白さ)の代わりにはしない。
 */
function startGame(setup: GameSetup, seed = 'playthrough') {
  const options = toInitialStateOptions(setup);
  return Client<GameState>({
    game: { ...EconBoardGame, seed, setup: (ctx) => EconBoardGame.setup!(ctx, options) },
    numPlayers: setup.numPlayers,
  });
}

type GameClient = ReturnType<typeof startGame>;

interface PlayLog {
  /** 各ターン終了の直前の状態(最後の要素が最終決算の直前) */
  beforeEndTurn: GameState[];
  destinationArrivals: Map<PlayerId, number>;
  propertyPurchases: Map<PlayerId, number>;
}

/**
 * 物件購入後にも残しておく現金。使い切ると支払い系イベントで破産し、既存ルールにより
 * 非破産者が1人以下になった時点で期間の途中でもゲームが終わるため、期間どおりの進行を確かめる
 * 結合テストでは控えめに買わせる。
 */
const CASH_RESERVE = 3000;

/**
 * ゲーム終了まで手番を進める。行き先は目的地 > 空き物件のある駅 > 先頭候補の順に選び、
 * 到着駅の空き物件を、現金を CASH_RESERVE 以上残せる場合に1件買う。
 * 破産者の手番は game.ts が自動でスキップする。
 */
function playToEnd(client: GameClient, maxTurns = 400): PlayLog {
  const log: PlayLog = {
    beforeEndTurn: [],
    destinationArrivals: new Map(),
    propertyPurchases: new Map(),
  };
  const increment = (counts: Map<PlayerId, number>, id: PlayerId) =>
    counts.set(id, (counts.get(id) ?? 0) + 1);

  while (!client.getState()!.G.gameOver) {
    if (log.beforeEndTurn.length >= maxTurns) throw new Error('ゲームが終了しない');
    client.moves.rollAndMove();
    const rolled = client.getState()!.G;
    const playerId = rolled.currentPlayerId;
    const vacant = new Set(
      rolled.properties.filter((p) => p.ownerPlayerId === null).map((p) => p.stationId),
    );
    const dest =
      rolled.reachableStationIds.find((id) => id === rolled.currentDestinationStationId) ??
      rolled.reachableStationIds.find((id) => vacant.has(id)) ??
      rolled.reachableStationIds[0];
    client.moves.moveTo(dest);
    if (dest === rolled.currentDestinationStationId) increment(log.destinationArrivals, playerId);

    const arrived = client.getState()!.G;
    expect(arrived.turnStage).toBe('arrived');
    const player = arrived.players.find((p) => p.id === playerId)!;
    const affordable = arrived.properties.find(
      (p) =>
        p.stationId === dest && p.ownerPlayerId === null && player.cash - p.price >= CASH_RESERVE,
    );
    if (affordable && !player.status.bankrupt) {
      client.moves.buyProperty(affordable.id);
      expect(
        client.getState()!.G.properties.find((p) => p.id === affordable.id)?.ownerPlayerId,
      ).toBe(playerId);
      increment(log.propertyPurchases, playerId);
    }

    log.beforeEndTurn.push(client.getState()!.G);
    client.moves.endTurn();
  }
  return log;
}

/** 破産で非破産者が1人以下になり、期間の途中で終わったか */
function endedByBankruptcy(G: GameState) {
  return G.logs.some((l) => l.message.includes('破産していないプレイヤーが1人以下'));
}

/** 月の進行ログ(settleMonth の「N年目M月になった」) */
function monthLogs(G: GameState) {
  return G.logs.filter((l) => /^\d+年目\d+月になった$/.test(l.message)).map((l) => l.message);
}

const scenarioIds = listScenarios().map((s) => s.id);

describe.each(scenarioIds)('短時間試遊プリセット(2人・1年): %s', (scenarioId) => {
  const setup = applyQuickPlayPreset({ ...DEFAULT_GAME_SETUP, scenarioId });

  it('選んだシナリオ・年数で始まり、12ヶ月分の手番一巡後に年次決算を経て勝敗が確定する', () => {
    const client = startGame(setup);
    const initial = client.getState()!.G;
    const scenario = getScenario(scenarioId);
    expect(initial).toMatchObject({
      scenarioId,
      gameLengthYears: 1,
      currentYear: 1,
      currentMonth: START_MONTH,
      gameOver: false,
    });
    expect(initial.map.id).toBe(scenario.map.id);
    expect(initial.players.map((p) => p.currentStationId)).toEqual([
      scenario.startStationId,
      scenario.startStationId,
    ]);

    const log = playToEnd(client);
    const G = client.getState()!.G;
    expect(endedByBankruptcy(G)).toBe(false);

    // 4月〜翌3月の12ヶ月 × 2人 = 24手番(破産者の自動スキップもターン番号を進める)
    expect(G.turnNumber).toBe(1 + 12 * 2);
    expect(log.beforeEndTurn.length).toBeLessThanOrEqual(24);
    expect(monthLogs(G)).toEqual(
      ['5', '6', '7', '8', '9', '10', '11', '12', '1', '2', '3'].map((m) => `1年目${m}月になった`),
    );

    // 最終手番の直前は3月。年は繰り上がらず、年次決算の後にゲーム終了
    const beforeFinal = log.beforeEndTurn.at(-1)!;
    expect(beforeFinal).toMatchObject({ currentYear: 1, currentMonth: 3, gameOver: false });
    expect(G).toMatchObject({ gameOver: true, currentYear: 1, currentMonth: 3 });
    expect(G.finalRanking).toHaveLength(2);
    expect(G.winnerPlayerIds.length).toBeGreaterThanOrEqual(1);
    expect(G.logs.at(-1)?.message).toContain('ゲーム終了');

    // 年次決算: 保有物件の収益が1回だけ支払われ、最終年なので価格改定は行わない
    const settlementLogs = G.logs.filter((l) => l.message.startsWith('年次決算'));
    const solvent = beforeFinal.players.filter((p) => !p.status.bankrupt);
    expect(settlementLogs).toHaveLength(solvent.length);
    let totalIncome = 0;
    for (const player of solvent) {
      // 3月末の所有の組み合わせによる相乗効果も、決算と同じ計算で加える
      const { bonusByProperty } = evaluatePlayerSynergies(beforeFinal, player.id);
      const march = player.ownedPropertyIds.reduce((sum, id) => {
        const property = beforeFinal.properties.find((p) => p.id === id)!;
        const regionId = findStation(beforeFinal, property.stationId)!.regionId;
        return (
          sum +
          calculatePropertyIncome(
            property,
            regionId,
            beforeFinal.economicState,
            bonusByProperty[id] ?? 0,
          )
        );
      }, 0);
      const income = Math.round((player.accruedIncomeTwelfths + march) / 12);
      totalIncome += income;
      expect(G.players.find((p) => p.id === player.id)?.cash).toBe(player.cash + income);
    }
    expect(totalIncome).toBeGreaterThan(0); // 決算の検証が空振りしていない
    expect(G.properties.map((p) => p.price)).toEqual(beforeFinal.properties.map((p) => p.price));

    // 終了画面の記録はゲーム内の実際の到着・購入と一致する
    expect(summarizePlayRecords(G)).toEqual(
      G.players.map((p) => ({
        playerId: p.id,
        destinationArrivals: log.destinationArrivals.get(p.id) ?? 0,
        propertyPurchases: log.propertyPurchases.get(p.id) ?? 0,
      })),
    );

    // 終了後の move はすべて無効
    client.moves.rollAndMove();
    client.moves.endTurn();
    expect(client.getState()!.G).toEqual(G);
  });

  it('終了パネルにシナリオ・期間・シード・記録とセットアップへの導線を表示する', () => {
    const client = startGame(setup, 'panel-seed');
    playToEnd(client);
    const G = client.getState()!.G;
    const html = renderToStaticMarkup(
      createElement(GameOverPanel, {
        G,
        scenarioName: getScenario(scenarioId).name,
        session: { seed: 'panel-seed', startedAt: Date.now() - 754_000 },
        skyline: {},
        open: true,
        onReplay: vi.fn(),
        onExitToSetup: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain(`${getScenario(scenarioId).name}・2人・全1年`);
    expect(html).toContain('シード panel-seed');
    expect(html).toContain('プレイ時間 12分34秒');
    expect(html).toMatch(/目的地到着 \d+回・物件購入 \d+件/);
    expect(html).toContain('セットアップに戻る');
  });
});

describe('シナリオ・人数・年数の組み合わせ', () => {
  const cases = scenarioIds.flatMap((scenarioId) =>
    GAME_LENGTH_CHOICES.flatMap((gameLengthYears) =>
      [2, 4].map((numPlayers) => ({ scenarioId, gameLengthYears, numPlayers })),
    ),
  );

  it.each(cases)(
    '$scenarioId・$numPlayers人・$gameLengthYears年: 最終年3月の決算で終了する',
    (setup) => {
      const client = startGame(setup);
      const log = playToEnd(client);
      const G = client.getState()!.G;
      const months = countGameMonths(setup.gameLengthYears);
      expect(endedByBankruptcy(G)).toBe(false);
      expect(G).toMatchObject({
        scenarioId: setup.scenarioId,
        gameLengthYears: setup.gameLengthYears,
        gameOver: true,
        currentYear: setup.gameLengthYears,
        currentMonth: 3,
      });
      expect(G.turnNumber).toBe(1 + months * setup.numPlayers);
      expect(monthLogs(G)).toHaveLength(months - 1);
      expect(G.finalRanking).toHaveLength(setup.numPlayers);
      // 年次決算は毎年1回ずつ(破産者は対象外)
      const settlementYears = new Set(
        G.logs.filter((l) => l.message.startsWith('年次決算')).map((l) => l.year),
      );
      expect([...settlementYears]).toEqual(
        Array.from({ length: setup.gameLengthYears }, (_, i) => i + 1),
      );
      expect(log.beforeEndTurn.at(-1)).toMatchObject({
        currentYear: setup.gameLengthYears,
        currentMonth: 3,
      });
    },
  );
});

describe('再プレイ', () => {
  it('終了後に新しく始めたゲームは前回の所有者・価格・現金を引き継がない', () => {
    const setup = applyQuickPlayPreset({ ...DEFAULT_GAME_SETUP, scenarioId: 'tokyo-subway' });
    const first = startGame(setup, 'replay');
    const firstInitial = first.getState()!.G;
    playToEnd(first);
    const finished = first.getState()!.G;
    expect(finished.properties.some((p) => p.ownerPlayerId !== null)).toBe(true);
    expect(finished.properties.some((p) => p.price !== p.basePrice)).toBe(false); // 1年は改定なし

    // 同じ設定・同じシードなら、前回の開始時とまったく同じ状態から始まる
    const again = startGame(setup, 'replay').getState()!.G;
    expect(again).toEqual(firstInitial);
    expect(again.properties.every((p) => p.ownerPlayerId === null)).toBe(true);
    expect(again.players.every((p) => p.ownedPropertyIds.length === 0)).toBe(true);
    expect(getScenario('tokyo-subway').properties.every((p) => p.ownerPlayerId === null)).toBe(
      true,
    );

    // 別シナリオ・別期間に切り替えても前回の状態は残らない
    const other = startGame({ ...DEFAULT_GAME_SETUP, numPlayers: 3 }).getState()!.G;
    expect(other).toMatchObject({ scenarioId: 'econopolis', gameLengthYears: 3, turnNumber: 1 });
    expect(other.players).toHaveLength(3);
    expect(other.properties.every((p) => p.ownerPlayerId === null)).toBe(true);
  });

  it('3年プレイで価格改定が起きても、次のゲームは基準価格から始まる', () => {
    const setup = { scenarioId: 'tokyo-subway', numPlayers: 2, gameLengthYears: 3 };
    const first = startGame(setup, 'replay-3y');
    playToEnd(first);
    expect(first.getState()!.G.properties.some((p) => p.price !== p.basePrice)).toBe(true);

    const replay = startGame(setup, 'replay-3y');
    const again = replay.getState()!.G;
    expect(again.properties.every((p) => p.price === p.basePrice)).toBe(true);
    expect(again.properties).toEqual(getScenario('tokyo-subway').properties);
    // 予兆の抽選、購入、年次改定、最終順位まで同じシード・行動で再現する。
    expect(first.getState()!.G.logs.some((entry) => entry.message.includes('予兆'))).toBe(true);
    playToEnd(replay);
    expect(replay.getState()!.G).toEqual(first.getState()!.G);
  });
});
