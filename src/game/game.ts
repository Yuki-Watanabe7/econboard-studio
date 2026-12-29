import type { Game, Move } from 'boardgame.io';
import { INVALID_MOVE } from 'boardgame.io/core';
import type { GameState, ItemId, PlayerId, PropertyId, StationId } from './types';
import { createInitialState, type InitialStateOptions } from './initialState';
import { findPlayer, findStation } from './rules/helpers';
import { applyDiceRoll, movePlayer } from './rules/movement';
import { resolveStationArrival } from './rules/stationEffects';
import { resolveDestinationArrival } from './rules/destination';
import { sellProperties } from './rules/sales';
import { buyProperty } from './rules/property';
import { endPlayerTurn } from './rules/settlement';
import {
  acceptTradeOffer,
  createTradeOffer,
  rejectTradeOffer,
  type TradeOfferInput,
} from './rules/trade';
import { applyEconomicEvent } from './rules/economy';
import { applyCashEvent } from './rules/cashEvents';
import { declareBankruptcy, skipBankruptPlayerTurn } from './rules/bankruptcy';
import { buyShopItem, handleUseItem } from './rules/items';
import { itemMassPool, sampleItems, shopOffers } from './data/items';
import { getGameScenario } from './scenarios';

/**
 * boardgame.io 統合レイヤー。
 *
 * 方針: ルールはすべて rules/ の純粋関数に置き、この層は
 * 「move 引数の受け取り → ルール関数呼び出し → 失敗時 INVALID_MOVE」だけを担当する。
 *
 * 現状はローカル(ホットシート)プレイ前提。トレードの受諾/拒否も同じ画面から
 * 操作するため、move の呼び出し元プレイヤー検証は行っていない(README 参照)。
 */

const rollAndMove: Move<GameState> = ({ G, random }) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  if (G.turnStage !== 'idle') return INVALID_MOVE;
  const result = applyDiceRoll(G, G.currentPlayerId, 1, () => random.Number());
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

const moveTo: Move<GameState> = ({ G, random }, toStationId: StationId) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  if (G.turnStage !== 'awaitingDestination') return INVALID_MOVE;
  if (!G.reachableStationIds.includes(toStationId)) return INVALID_MOVE;

  const moved = movePlayer(G, G.currentPlayerId, toStationId);
  if (!moved.ok) return INVALID_MOVE;
  // 到着効果の解決順: 移動ログ → 目的地到着報酬 → 駅種別効果(経済/所持金イベント)
  const destination = resolveDestinationArrival(moved.state, G.currentPlayerId, () =>
    random.Number(),
  );
  if (!destination.ok) return INVALID_MOVE;
  const scenario = getGameScenario(G);
  const arrival = resolveStationArrival(
    destination.state,
    G.currentPlayerId,
    scenario.economicEvents,
    scenario.cashEvents,
    () => random.Number(),
    sampleItems,
    itemMassPool,
  );
  if (!arrival.ok) return INVALID_MOVE;
  return { ...arrival.state, reachableStationIds: [], turnStage: 'arrived' as const };
};

const buyPropertyMove: Move<GameState> = ({ G }, propertyId: PropertyId) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  if (G.turnStage !== 'arrived') return INVALID_MOVE;
  const result = buyProperty(G, G.currentPlayerId, propertyId);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

const sellPropertiesMove: Move<GameState> = (
  { G },
  ids: PropertyId[],
  paymentId: number | null,
) => {
  const result = sellProperties(G, G.pendingPayment?.playerId ?? G.currentPlayerId, ids, paymentId);
  return result.ok ? result.state : INVALID_MOVE;
};

const endTurnMove: Move<GameState> = ({ G, ctx, events, random }) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  // サイコロ前('idle')・移動途中('awaitingDestination')ではターンを終了できない。
  // 手番は必ず「サイコロ → 移動 → (任意で購入等) → ターン終了」の順に進む(issue #3)。
  if (G.turnStage !== 'arrived') return INVALID_MOVE;
  const isLastPlayerInRound = ctx.playOrderPos === ctx.numPlayers - 1;
  // 乱数は経済ニュースと年度末の物件価格改定(fluctuatePropertyPrices)に使われる
  const result = endPlayerTurn(G, isLastPlayerInRound, () => random.Number());
  if (!result.ok) return INVALID_MOVE;
  // 最終年の年次決算でゲームが終了した場合は手番を回さない
  if (!result.state.gameOver) {
    events.endTurn();
  }
  return result.state;
};

const createTradeOfferMove: Move<GameState> = (
  { G },
  input: Omit<TradeOfferInput, 'fromPlayerId'>,
) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const result = createTradeOffer(G, { ...input, fromPlayerId: G.currentPlayerId });
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

const acceptTradeOfferMove: Move<GameState> = ({ G }, offerId: string) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const result = acceptTradeOffer(G, offerId);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

const rejectTradeOfferMove: Move<GameState> = ({ G }, offerId: string) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const result = rejectTradeOffer(G, offerId);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

/** 開発用: 経済イベントを手動発火する(通常はイベント駅への到着時と予兆の実現時に発生) */
const triggerEconomicEvent: Move<GameState> = ({ G }, eventId: string) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const event = getGameScenario(G).economicEvents.find((e) => e.id === eventId);
  if (!event) return INVALID_MOVE;
  const result = applyEconomicEvent(G, event);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

/** 開発用: 任意の所持金イベントを現在手番のプレイヤーに手動発火する(通常の発生は所持金イベント駅到着時 → moveTo) */
const triggerCashEvent: Move<GameState> = ({ G }, cashEventId: string) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const event = getGameScenario(G).cashEvents.find((e) => e.id === cashEventId);
  if (!event) return INVALID_MOVE;
  const result = applyCashEvent(G, G.currentPlayerId, event);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

/** 所持アイテムを使用する。使用可能なタイミング外・破産・ゲーム終了後は INVALID_MOVE */
const useItemMove: Move<GameState> = ({ G, random }, instanceId: string) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const result = handleUseItem(G, G.currentPlayerId, instanceId, sampleItems, () =>
    random.Number(),
  );
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

/**
 * ショップマスでアイテムを購入する。到着後('arrived')・ショップマス上でのみ有効。
 * 現金不足・所持上限・ゲーム終了後・非ショップマスは INVALID_MOVE。
 */
const buyShopItemMove: Move<GameState> = ({ G }, itemId: ItemId) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  if (G.turnStage !== 'arrived') return INVALID_MOVE;
  const player = findPlayer(G, G.currentPlayerId);
  if (!player) return INVALID_MOVE;
  const station = findStation(G, player.currentStationId);
  if (station?.stationType !== 'shop') return INVALID_MOVE;
  const offer = shopOffers.find((o) => o.itemId === itemId);
  if (!offer) return INVALID_MOVE;
  const result = buyShopItem(G, G.currentPlayerId, offer, sampleItems);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

/** 開発用: 指定プレイヤーを強制的に破産させる(将来は支払い系イベントから発生する想定) */
const forceBankruptcy: Move<GameState> = ({ G }, playerId: PlayerId) => {
  if (G.gameOver || G.pendingPayment) return INVALID_MOVE;
  const result = declareBankruptcy(G, playerId);
  if (!result.ok) return INVALID_MOVE;
  return result.state;
};

export const EconBoardGame: Game<GameState> = {
  name: 'econboard',

  // setupData でシナリオ・ゲーム年数等を注入する(セットアップ画面の選択は setup.ts の toInitialStateOptions で変換)
  // 乱数は最初の目的地と予兆の抽選に使う
  setup: ({ ctx, random }, setupData?: InitialStateOptions) =>
    createInitialState(ctx.numPlayers, setupData, () => random.Number()),

  minPlayers: 2,
  maxPlayers: 4,

  // 手番・月の更新はルールを通す。支払い中などに画面から直接手番を飛ばせないようにする。
  events: {
    endTurn: false,
    pass: false,
    endPhase: false,
    setPhase: false,
    endGame: false,
    setActivePlayers: false,
    endStage: false,
    setStage: false,
  },

  turn: {
    onBegin: ({ G, ctx, events, random }) => {
      let next: GameState = { ...G, currentPlayerId: ctx.currentPlayer as PlayerId };
      // 破産プレイヤーの手番は自動スキップする(カレンダー進行は endPlayerTurn で通常どおり行う)
      const player = findPlayer(next, next.currentPlayerId);
      if (!next.gameOver && player?.status.bankrupt) {
        const result = skipBankruptPlayerTurn(next, ctx.playOrderPos === ctx.numPlayers - 1, () =>
          random.Number(),
        );
        if (result.ok) {
          next = result.state;
          // スキップ中の年次決算でゲームが終了した場合は手番を回さない
          if (!next.gameOver) {
            events.endTurn();
          }
        }
      }
      return next;
    },
  },

  moves: {
    rollAndMove,
    moveTo,
    buyProperty: buyPropertyMove,
    sellProperties: sellPropertiesMove,
    endTurn: endTurnMove,
    createTradeOffer: createTradeOfferMove,
    acceptTradeOffer: acceptTradeOfferMove,
    rejectTradeOffer: rejectTradeOfferMove,
    useItem: useItemMove,
    buyShopItem: buyShopItemMove,
    triggerEconomicEvent,
    triggerCashEvent,
    forceBankruptcy,
  },
};
