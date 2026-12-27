import { getGameScenario } from '../game/scenarios';
import { countRemainingMonths } from '../game/rules/settlement';
import type { BoardProps } from 'boardgame.io/react';
import type { GameState } from '../game/types';
import { MapView } from './MapView';
import { PlayerPanel } from './PlayerPanel';
import { PropertyList } from './PropertyList';
import { GameLog } from './GameLog';
import { TradePanel } from './TradePanel';
import { ItemPanel } from './ItemPanel';
import { ShopPanel } from './ShopPanel';
import { DebugPanel } from './DebugPanel';
import { GameOverPanel } from './GameOverPanel';
import { playerColor } from './constants';

/** 1回のプレイ(セットアップ画面から開始した1ゲーム)の記録。GameState の外で App が持つ */
export interface GameSession {
  /** boardgame.io の乱数シード。同じ設定・同じ操作なら同じ展開を再現できる */
  seed: string;
  /** 開始時刻(Date.now())。終了時のプレイ時間表示に使う */
  startedAt: number;
}

export interface GameBoardProps extends BoardProps<GameState> {
  session: GameSession;
  /** このゲームを破棄してセットアップ画面に戻る */
  onExitToSetup: () => void;
}

/**
 * メイン画面。boardgame.io の Client から G / ctx / moves を受け取り、
 * 各パネルに配る。状態の解釈・変更はすべてゲーム層に委ねる。
 */
export function GameBoard({ G, ctx, moves, session, onExitToSetup }: GameBoardProps) {
  const currentPlayerId = ctx.currentPlayer;
  const currentPlayer = G.players.find((p) => p.id === currentPlayerId);
  const destinationStation = G.map.stations.find((s) => s.id === G.currentDestinationStationId);
  const scenario = getGameScenario(G);

  const exitToSetup = () => {
    // ゲーム途中の設定変更は新規ゲーム扱い。進行中の状態は保存しない
    if (
      G.gameOver ||
      window.confirm(
        '進行中のゲームを終了してセットアップ画面に戻りますか?(このゲームは保存されません)',
      )
    ) {
      onExitToSetup();
    }
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <h1>EconBoard Studio</h1>
          <span className="game-setup-label">
            {scenario.name}・全{G.gameLengthYears}年({G.gameLengthYears}年目12月の決算で終了)
          </span>
        </div>
        <div className="turn-info">
          <span>
            {G.currentYear}年目{G.currentMonth}月
          </span>
          {!G.gameOver && <span>残り{countRemainingMonths(G)}ヶ月</span>}
          <span>ターン {G.turnNumber}</span>
          <span className="destination-label">⚑ 目的地: {destinationStation?.name}</span>
          {G.gameOver ? (
            <span className="current-player">ゲーム終了</span>
          ) : (
            <span className="current-player" style={{ color: playerColor(currentPlayerId) }}>
              ● {currentPlayer?.name} の手番
            </span>
          )}
          <button type="button" className="button-secondary" onClick={exitToSetup}>
            セットアップに戻る
          </button>
        </div>
      </header>

      <div className="layout">
        <main className="board-area">
          {G.gameOver && (
            <GameOverPanel
              G={G}
              scenarioName={scenario.name}
              session={session}
              onExitToSetup={onExitToSetup}
            />
          )}
          <MapView
            map={G.map}
            geography={scenario.geography}
            players={G.players.filter((p) => !p.status.bankrupt)}
            currentPlayerId={currentPlayerId}
            reachableStationIds={G.turnStage === 'awaitingDestination' ? G.reachableStationIds : []}
            destinationStationId={G.currentDestinationStationId}
            onStationClick={(stationId) => moves.moveTo(stationId)}
          />

          <div className="controls panel">
            <button
              onClick={() => moves.rollAndMove()}
              disabled={G.gameOver || G.turnStage !== 'idle'}
            >
              サイコロを振る
            </button>
            {G.lastDiceRoll !== null && (
              <span className="dice-result">
                出目:{' '}
                {G.lastDiceRolls.length > 1
                  ? `${G.lastDiceRolls.join(' + ')} = ${G.lastDiceRoll}`
                  : G.lastDiceRoll}
              </span>
            )}
            {G.turnStage === 'awaitingDestination' && (
              <span className="hint">光っている駅をクリックして移動先を選ぶ</span>
            )}
            <button
              onClick={() => moves.endTurn()}
              disabled={G.gameOver || G.turnStage !== 'arrived'}
            >
              ターン終了
            </button>
          </div>

          <PropertyList
            G={G}
            currentPlayerId={currentPlayerId}
            canBuy={!G.gameOver && G.turnStage === 'arrived'}
            onBuy={(propertyId) => moves.buyProperty(propertyId)}
          />
        </main>

        <aside className="sidebar">
          <PlayerPanel G={G} currentPlayerId={currentPlayerId} />
          {!G.gameOver && (
            <ItemPanel
              G={G}
              currentPlayerId={currentPlayerId}
              onUseItem={(instanceId) => moves.useItem(instanceId)}
            />
          )}
          {!G.gameOver && (
            <ShopPanel
              G={G}
              currentPlayerId={currentPlayerId}
              onBuy={(itemId) => moves.buyShopItem(itemId)}
            />
          )}
          {!G.gameOver && (
            <TradePanel
              G={G}
              currentPlayerId={currentPlayerId}
              onCreateOffer={(input) => moves.createTradeOffer(input)}
              onAccept={(offerId) => moves.acceptTradeOffer(offerId)}
              onReject={(offerId) => moves.rejectTradeOffer(offerId)}
            />
          )}
          <GameLog logs={G.logs} />
          <DebugPanel
            G={G}
            onTriggerEvent={(eventId) => moves.triggerEconomicEvent(eventId)}
            onTriggerCashEvent={(cashEventId) => moves.triggerCashEvent(cashEventId)}
            onForceBankruptcy={(playerId) => moves.forceBankruptcy(playerId)}
          />
        </aside>
      </div>
    </div>
  );
}
