import { SETTLEMENT_MONTH, START_MONTH } from './rules/calendar';
import type { GameState, ItemId, Player } from './types';
import { DEFAULT_SCENARIO_ID, getScenario } from './scenarios';
import { updateEconomicNews } from './rules/news';
import { determineDestinationReward, selectDestinationStation } from './rules/destination';
import { recordSettlement } from './rules/settlement';
import { grantItem } from './rules/items';

export const INITIAL_CASH = 10000;
/** 既定シナリオの開始駅。実際のゲームでは選択したシナリオの開始駅を使う。 */
export const START_STATION_ID = getScenario(DEFAULT_SCENARIO_ID).startStationId;
/** 既定のゲーム年数。この年の年次決算をもってゲーム終了となる */
export const DEFAULT_GAME_LENGTH_YEARS = 3;
export { START_MONTH };
/**
 * 既定の初期所持アイテム。全プレイヤーに配布する。
 * アイテム入手マス・ショップマス(issue #17)でゲーム中に自然にアイテムを得られるようになったため、
 * 初期配布は所持上限(MAX_INVENTORY_SIZE = 3)内に抑え、入手マスで増やす余地を残す。
 * 残りの複数サイコロ系アイテム(triple-dice / reroll-dice)は入手マス・ショップから獲得できる。
 */
export const DEFAULT_STARTING_ITEM_IDS: ItemId[] = ['grant-cash-small', 'double-dice'];

/** 初期状態のオプション。セットアップ画面(src/game/setup.ts の GameSetup)から注入する */
export interface InitialStateOptions {
  scenarioId?: string;
  gameLengthYears?: number;
  /** 全プレイヤーに配布する初期所持アイテム。省略時は DEFAULT_STARTING_ITEM_IDS */
  startingItemIds?: ItemId[];
}

/**
 * 初期状態を生成する。
 * プレイヤー ID は boardgame.io の playerID('0', '1', ...)と一致させる。
 * 乱数は最初の目的地と予兆の抽選に使う(boardgame.io の setup から注入。既定は先頭候補固定)。
 */
export function createInitialState(
  numPlayers: number,
  options: InitialStateOptions = {},
  random: () => number = () => 0,
): GameState {
  const { scenarioId = DEFAULT_SCENARIO_ID } = options;
  const scenario = getScenario(scenarioId);
  const { startStationId } = scenario;
  const gameLengthYears = options.gameLengthYears ?? DEFAULT_GAME_LENGTH_YEARS;
  if (!Number.isInteger(gameLengthYears) || gameLengthYears < 1) {
    throw new Error(`ゲーム年数は1以上の整数で指定する: ${gameLengthYears}`);
  }
  const startingItemIds = options.startingItemIds ?? DEFAULT_STARTING_ITEM_IDS;
  const players: Player[] = Array.from({ length: numPlayers }, (_, i) => ({
    id: String(i),
    name: `プレイヤー${i + 1}`,
    cash: INITIAL_CASH,
    currentStationId: startStationId,
    ownedPropertyIds: [],
    accruedIncomeTwelfths: 0,
    netWorth: INITIAL_CASH,
    status: { skipNextTurn: false, bankrupt: false },
    inventory: [],
  }));

  // 最初の目的地。全員が立つスタート駅は除外する(開始と同時の到着を防ぐ)
  const destinationStationId =
    selectDestinationStation(scenario.map.stations, random, [startStationId]) ?? startStationId;
  const destinationReward = determineDestinationReward(scenario, players, destinationStationId);
  const destinationName =
    scenario.map.stations.find((s) => s.id === destinationStationId)?.name ?? destinationStationId;

  let state: GameState = {
    scenarioId,
    players,
    currentPlayerId: '0',
    turnNumber: 1,
    currentMonth: START_MONTH,
    currentYear: 1,
    map: structuredClone(scenario.map),
    properties: scenario.properties.map((p) => ({ ...p })),
    logs: [
      {
        id: 0,
        turnNumber: 1,
        year: 1,
        month: START_MONTH,
        type: 'system',
        message: `ゲーム開始(${scenario.name}・${numPlayers}人プレイ・全${gameLengthYears}年)。${gameLengthYears}年目${SETTLEMENT_MONTH}月末の年次決算で総資産1位が勝利!`,
      },
      {
        id: 1,
        turnNumber: 1,
        year: 1,
        month: START_MONTH,
        type: 'destination',
        message: `最初の目的地は ${destinationName} に決まった。先着報酬 ${destinationReward.toLocaleString()}G`,
      },
    ],
    pendingTradeOffer: null,
    pendingPayment: null,
    economicState: { activeModifiers: [], forecast: null },
    currentDestinationStationId: destinationStationId,
    currentDestinationReward: destinationReward,
    purchaseDiscountLimit: 0,
    lastDiceRoll: null,
    lastDiceRolls: [],
    diceRollCount: 0,
    reachableStationIds: [],
    turnStage: 'idle',
    nextLogId: 2,
    nextTradeOfferId: 1,
    nextItemInstanceId: 0,
    gameLengthYears,
    gameOver: false,
    winnerPlayerIds: [],
    finalRanking: [],
    settlementHistory: [],
  };

  for (const player of players) {
    for (const itemId of startingItemIds) {
      state = grantItem(state, player.id, itemId);
    }
  }

  return updateEconomicNews(recordSettlement(state), random);
}
