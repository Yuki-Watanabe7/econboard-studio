import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SetupScreen } from '../../components/SetupScreen';
import { EconBoardGame } from '../game';
import { createInitialState, DEFAULT_GAME_LENGTH_YEARS } from '../initialState';
import { addLog } from '../rules/helpers';
import { summarizePlayRecords } from '../rules/playRecord';
import { countRemainingMonths } from '../rules/settlement';
import { listScenarios } from '../scenarios';
import {
  applyQuickPlayPreset,
  countGameMonths,
  DEFAULT_GAME_SETUP,
  GAME_LENGTH_CHOICES,
  isQuickPlaySetup,
  PLAYER_COUNT_CHOICES,
  toInitialStateOptions,
  type GameSetup,
} from '../setup';
import { setupState } from './testUtils';

function renderSetupScreen(setup: GameSetup) {
  return renderToStaticMarkup(
    createElement(SetupScreen, {
      scenarios: listScenarios(),
      setup,
      seed: '',
      onChange: vi.fn(),
      onSeedChange: vi.fn(),
      onStart: vi.fn(),
    }),
  );
}

describe('セットアップの選択肢', () => {
  it('エコノポリスと東京地下鉄を登録順に選べる', () => {
    expect(listScenarios()).toEqual([
      { id: 'econopolis', name: 'エコノポリス' },
      { id: 'tokyo-subway', name: '東京地下鉄' },
    ]);
  });

  it('人数は boardgame.io の最少〜最多人数、年数は1年と従来の3年を選べる', () => {
    expect(PLAYER_COUNT_CHOICES).toEqual([EconBoardGame.minPlayers, 3, EconBoardGame.maxPlayers]);
    expect(GAME_LENGTH_CHOICES).toEqual([1, 3]);
    expect(DEFAULT_GAME_LENGTH_YEARS).toBe(3);
  });

  it('既定の設定は従来の初期状態(エコノポリス・3年)と同じ状態を作る', () => {
    expect(DEFAULT_GAME_SETUP).toEqual({
      scenarioId: 'econopolis',
      numPlayers: 2,
      gameLengthYears: 3,
    });
    expect(createInitialState(2, toInitialStateOptions(DEFAULT_GAME_SETUP))).toEqual(
      createInitialState(2),
    );
  });

  it('短時間試遊プリセットは2人・1年にし、選択中のシナリオを保つ', () => {
    const setup = { scenarioId: 'tokyo-subway', numPlayers: 4, gameLengthYears: 3 };
    expect(isQuickPlaySetup(setup)).toBe(false);
    const quick = applyQuickPlayPreset(setup);
    expect(quick).toEqual({ scenarioId: 'tokyo-subway', numPlayers: 2, gameLengthYears: 1 });
    expect(isQuickPlaySetup(quick)).toBe(true);
    expect(setup.numPlayers).toBe(4); // 元の設定は変更しない
  });

  it('期間の月数は4月開始・最終年3月決算で数える(1年=12ヶ月、3年=36ヶ月)', () => {
    expect(countGameMonths(1)).toBe(12);
    expect(countGameMonths(3)).toBe(36);
  });

  it('選択したシナリオと年数を初期状態とログに反映する', () => {
    const state = createInitialState(3, {
      scenarioId: 'tokyo-subway',
      gameLengthYears: 1,
    });
    expect(state).toMatchObject({ scenarioId: 'tokyo-subway', gameLengthYears: 1 });
    expect(state.players).toHaveLength(3);
    expect(state.logs[0].message).toContain('東京地下鉄・3人プレイ・全1年');
    expect(state.logs[0].message).toContain('1年目3月末の年次決算');
  });

  it('1以上の整数でないゲーム年数は開始時に拒否する', () => {
    for (const gameLengthYears of [0, -1, 1.5, Number.NaN]) {
      expect(() => createInitialState(2, { gameLengthYears })).toThrow('ゲーム年数');
    }
  });
});

describe('残り月数', () => {
  it('現在の月を含めて最終年3月まで数え、終了後は0', () => {
    const quick = createInitialState(2, { gameLengthYears: 1 });
    expect(countRemainingMonths(quick)).toBe(12);
    expect(countRemainingMonths(createInitialState(2))).toBe(36);
    expect(countRemainingMonths({ ...quick, currentMonth: 12 })).toBe(4);
    expect(countRemainingMonths({ ...quick, currentMonth: 1 })).toBe(3);
    expect(countRemainingMonths({ ...quick, currentMonth: 3 })).toBe(1);
    expect(
      countRemainingMonths({ ...quick, gameLengthYears: 3, currentYear: 2, currentMonth: 1 }),
    ).toBe(15);
    expect(countRemainingMonths({ ...quick, currentMonth: 3, gameOver: true })).toBe(0);
  });
});

describe('試遊記録の集計', () => {
  it('目的地到着と物件購入をプレイヤーごとに数え、目的地の抽選ログは数えない', () => {
    let state = setupState(2); // 初期ログに「最初の目的地」(playerId なし)を含む
    state = addLog(state, 'destination', '目的地に到着', '0');
    state = addLog(state, 'destination', '次の目的地が決まった');
    state = addLog(state, 'purchase', '購入', '1');
    state = addLog(state, 'purchase', '購入', '1');
    state = addLog(state, 'trade', 'トレード成立', '0');
    expect(summarizePlayRecords(state)).toEqual([
      { playerId: '0', destinationArrivals: 1, propertyPurchases: 0 },
      { playerId: '1', destinationArrivals: 0, propertyPurchases: 2 },
    ]);
  });
});

describe('セットアップ画面', () => {
  it('両シナリオ・2〜4人・1年/3年・短時間試遊プリセットを表示する', () => {
    const html = renderSetupScreen(DEFAULT_GAME_SETUP);
    for (const text of [
      'エコノポリス',
      '東京地下鉄',
      '2人',
      '3人',
      '4人',
      '1年(12ヶ月)',
      '3年(36ヶ月)',
      '短時間試遊プリセット(2人・1年)',
      'ゲーム開始',
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('エコノポリス・2人・全3年');
    expect(html).toContain('3年目3月末の年次決算');
  });

  it('短時間試遊の設定では期間と手番数を示し、プリセットボタンを無効にする', () => {
    const html = renderSetupScreen(
      applyQuickPlayPreset({ ...DEFAULT_GAME_SETUP, scenarioId: 'tokyo-subway' }),
    );
    expect(html).toContain('東京地下鉄・2人・全1年');
    expect(html).toContain('12ヶ月、手番は計24回');
    expect(html).toContain('短時間試遊の設定です');
    expect(html).toMatch(/<button type="button" class="button-secondary" disabled="">/);
  });
});
