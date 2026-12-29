import { DEFAULT_GAME_LENGTH_YEARS, START_MONTH, type InitialStateOptions } from './initialState';
import { countRemainingMonths } from './rules/settlement';
import { DEFAULT_SCENARIO_ID } from './scenarios';

/**
 * セットアップ画面で選ぶ1プレイ分の設定。
 * ゲーム途中で変えることはできず、変更は新しいゲームとして始める。
 */
export interface GameSetup {
  scenarioId: string;
  numPlayers: number;
  gameLengthYears: number;
}

/** 選択できるプレイ人数(EconBoardGame の minPlayers〜maxPlayers と一致させる) */
export const PLAYER_COUNT_CHOICES = [2, 3, 4] as const;

/** 選択できるゲーム年数。1年は短時間試遊用、3年は従来の既定値 */
export const GAME_LENGTH_CHOICES = [1, DEFAULT_GAME_LENGTH_YEARS] as const;

/** 既定の設定。従来どおりエコノポリス・3年で、人数は最少の2人 */
export const DEFAULT_GAME_SETUP: GameSetup = {
  scenarioId: DEFAULT_SCENARIO_ID,
  numPlayers: PLAYER_COUNT_CHOICES[0],
  gameLengthYears: DEFAULT_GAME_LENGTH_YEARS,
};

/**
 * 短時間試遊プリセット: 2人・1年(4月〜翌3月の12ヶ月、計24手番)。シナリオは選択中のまま。
 * 10〜15分は試遊の目標値で、実測していない(README「比較試遊の手順」参照)。
 */
export const QUICK_PLAY_PRESET = { numPlayers: 2, gameLengthYears: 1 } as const;

export function applyQuickPlayPreset(setup: GameSetup): GameSetup {
  return { ...setup, ...QUICK_PLAY_PRESET };
}

export function isQuickPlaySetup(setup: GameSetup): boolean {
  return (
    setup.numPlayers === QUICK_PLAY_PRESET.numPlayers &&
    setup.gameLengthYears === QUICK_PLAY_PRESET.gameLengthYears
  );
}

/** 開始から最終年の年次決算までの月数(1年なら4月〜翌3月の12ヶ月) */
export function countGameMonths(gameLengthYears: number): number {
  return countRemainingMonths({
    currentYear: 1,
    currentMonth: START_MONTH,
    gameLengthYears,
    gameOver: false,
  });
}

/** boardgame.io の setupData(createInitialState のオプション)に変換する */
export function toInitialStateOptions(setup: GameSetup): InitialStateOptions {
  return { scenarioId: setup.scenarioId, gameLengthYears: setup.gameLengthYears };
}
