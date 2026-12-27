import { useMemo, useState } from 'react';
import type { BoardProps } from 'boardgame.io/react';
import { getGameScenario } from '../game/scenarios';
import { countRemainingMonths } from '../game/rules/settlement';
import type { GameState, StationId, TurnStage } from '../game/types';
import { ActionDock } from './ActionDock';
import { DebugPanel } from './DebugPanel';
import { GameHeader } from './GameHeader';
import { GameLog } from './GameLog';
import { GameOverPanel } from './GameOverPanel';
import { ItemPanel } from './ItemPanel';
import { buildRouteModel } from './map/routeModel';
import { MapStage, type FocusRequest } from './MapStage';
import { MovePanel } from './MovePanel';
import { PlayerSummary } from './PlayerSummary';
import { PropertyList } from './PropertyList';
import { ShopPanel } from './ShopPanel';
import { SidePanel, type SideTab } from './SidePanel';
import { TradePanel } from './TradePanel';
import { getScenarioAppearance } from './scenery';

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
  /** 同じ設定で新しいゲームを始める(終了画面の「もう一度」) */
  onReplay?: () => void;
  /** 開発用パネルを使えるようにする(App が ?debug=1 のときだけ true にする) */
  debugEnabled?: boolean;
}

/**
 * メイン画面。マップを主役に置き、常に必要な情報(年月・目的地・各プレイヤー・手番の操作)だけを
 * 上下の帯に出す。物件・アイテム・トレード・ログは右のパネルで必要なときに開く。
 * boardgame.io の Client から G / ctx / moves を受け取って各部品に配り、状態の解釈・変更はゲーム層に委ねる。
 */
export function GameBoard({
  G,
  ctx,
  moves,
  session,
  onExitToSetup,
  onReplay,
  debugEnabled = false,
}: GameBoardProps) {
  const [sideTab, setSideTab] = useState<SideTab | null>(
    !G.gameOver && G.turnStage === 'awaitingDestination' ? 'move' : null,
  );
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [resultOpen, setResultOpen] = useState(true);
  const [debugOpen, setDebugOpen] = useState(false);
  /** 盤面・移動先パネルで選んでいる駅。移動先を選んでいる間は候補の比較に使う(選ぶだけでは移動しない) */
  const [selectedStationId, setSelectedStationId] = useState<StationId | null>(null);

  const currentPlayerId = ctx.currentPlayer;
  const currentPlayer = G.players.find((p) => p.id === currentPlayerId);
  const destinationStation = G.map.stations.find((s) => s.id === G.currentDestinationStationId);
  const scenario = getGameScenario(G);
  const appearance = getScenarioAppearance(scenario.id);
  const currentStation = G.map.stations.find((s) => s.id === currentPlayer?.currentStationId);
  const propertiesHere = G.properties.filter((p) => p.stationId === currentStation?.id);
  const atShop = !G.gameOver && G.turnStage === 'arrived' && currentStation?.stationType === 'shop';
  const routeModel = useMemo(
    () => buildRouteModel(G.map, scenario.geography, appearance.lineStyles, appearance.lineStubs),
    [G.map, scenario.geography, appearance],
  );
  const choosing = !G.gameOver && G.turnStage === 'awaitingDestination';
  // 破産したプレイヤーの駒は盤面から外す(プレイヤー一覧では灰色の駒で示す)
  const boardPlayers = useMemo(() => G.players.filter((p) => !p.status.bankrupt), [G.players]);
  const selectedCandidate =
    choosing && selectedStationId && G.reachableStationIds.includes(selectedStationId)
      ? selectedStationId
      : null;

  // 手番の段階が変わったらパネルを合わせる: サイコロ後は「移動先」を開き、到着後は物件を見せる
  const [prevStage, setPrevStage] = useState<TurnStage | 'over'>(G.gameOver ? 'over' : G.turnStage);
  const stage = G.gameOver ? 'over' : G.turnStage;
  if (prevStage !== stage) {
    setPrevStage(stage);
    if (stage === 'awaitingDestination') {
      setSelectedStationId(null);
      setSideTab('move');
    } else if (prevStage === 'awaitingDestination') {
      setSideTab(stage === 'arrived' && propertiesHere.length > 0 ? 'property' : null);
    } else if (sideTab === 'move') {
      setSideTab(null);
    }
  }

  const confirmMove = () => {
    if (selectedCandidate) moves.moveTo(selectedCandidate);
  };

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

  const badges: Partial<Record<SideTab, { text: string; alert?: boolean }>> = {};
  if (propertiesHere.length > 0) {
    badges.property = {
      text: String(propertiesHere.length),
      alert: G.turnStage === 'arrived' && propertiesHere.some((p) => p.ownerPlayerId === null),
    };
  }
  if (currentPlayer && currentPlayer.inventory.length > 0) {
    badges.items = { text: String(currentPlayer.inventory.length), alert: atShop };
  } else if (atShop) {
    badges.items = { text: '店', alert: true };
  }
  if (G.pendingTradeOffer) badges.trade = { text: '!', alert: true };
  if (choosing)
    badges.move = { text: String(G.reachableStationIds.length), alert: !selectedCandidate };

  return (
    <div className="game-screen" data-scenario={scenario.id}>
      <GameHeader
        scenarioName={scenario.name}
        gameLengthYears={G.gameLengthYears}
        year={G.currentYear}
        month={G.currentMonth}
        remainingMonths={countRemainingMonths(G)}
        turnNumber={G.turnNumber}
        gameOver={G.gameOver}
        destinationName={destinationStation?.name ?? ''}
        latestLog={G.logs[G.logs.length - 1]}
        onFocusDestination={() =>
          setFocusRequest({
            stationId: G.currentDestinationStationId,
            nonce: (focusRequest?.nonce ?? 0) + 1,
          })
        }
        onOpenLog={() => setSideTab('log')}
        onToggleDebug={debugEnabled ? () => setDebugOpen(!debugOpen) : undefined}
        debugOpen={debugOpen}
        onExit={exitToSetup}
      />

      <div className={`game-body ${sideTab ? 'game-body--panel-open' : ''}`}>
        <main className="board-area">
          <MapStage
            map={G.map}
            scenarioId={scenario.id}
            geography={scenario.geography}
            routeModel={routeModel}
            players={boardPlayers}
            properties={G.properties}
            currentPlayerId={currentPlayerId}
            showTurn={!G.gameOver}
            reachableStationIds={choosing ? G.reachableStationIds : []}
            destinationStationId={G.currentDestinationStationId}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
            focusRequest={focusRequest}
          />
          {G.gameOver && (
            <GameOverPanel
              G={G}
              scenarioName={scenario.name}
              session={session}
              skyline={appearance.skyline}
              open={resultOpen}
              onReplay={onReplay ?? onExitToSetup}
              onExitToSetup={onExitToSetup}
              onClose={() => setResultOpen(false)}
            />
          )}
          {debugEnabled && debugOpen && (
            <DebugPanel
              G={G}
              onTriggerEvent={(eventId) => moves.triggerEconomicEvent(eventId)}
              onTriggerCashEvent={(cashEventId) => moves.triggerCashEvent(cashEventId)}
              onForceBankruptcy={(playerId) => moves.forceBankruptcy(playerId)}
              onClose={() => setDebugOpen(false)}
            />
          )}
        </main>

        <SidePanel
          activeTab={sideTab}
          onChange={setSideTab}
          badges={badges}
          hiddenTabs={choosing ? [] : ['move']}
        >
          {sideTab === 'move' && choosing && (
            <MovePanel
              G={G}
              currentPlayerId={currentPlayerId}
              routeModel={routeModel}
              selectedStationId={selectedCandidate}
              onSelect={setSelectedStationId}
              onConfirm={confirmMove}
            />
          )}
          {sideTab === 'property' && (
            <PropertyList
              G={G}
              currentPlayerId={currentPlayerId}
              canBuy={!G.gameOver && G.turnStage === 'arrived'}
              onBuy={(propertyId) => moves.buyProperty(propertyId)}
            />
          )}
          {sideTab === 'items' && (
            <>
              <ShopPanel
                G={G}
                currentPlayerId={currentPlayerId}
                onBuy={(itemId) => moves.buyShopItem(itemId)}
              />
              <ItemPanel
                G={G}
                currentPlayerId={currentPlayerId}
                onUseItem={(instanceId) => moves.useItem(instanceId)}
              />
            </>
          )}
          {sideTab === 'trade' &&
            (G.gameOver ? (
              <p className="muted">ゲーム終了後はトレードできない</p>
            ) : (
              <TradePanel
                G={G}
                currentPlayerId={currentPlayerId}
                onCreateOffer={(input) => moves.createTradeOffer(input)}
                onAccept={(offerId) => moves.acceptTradeOffer(offerId)}
                onReject={(offerId) => moves.rejectTradeOffer(offerId)}
              />
            ))}
          {sideTab === 'log' && <GameLog logs={G.logs} />}
        </SidePanel>
      </div>

      <footer className="game-hud">
        <PlayerSummary G={G} currentPlayerId={currentPlayerId} />
        <ActionDock
          G={G}
          currentPlayerId={currentPlayerId}
          onRoll={() => moves.rollAndMove()}
          selectedStationName={
            selectedCandidate
              ? G.map.stations.find((st) => st.id === selectedCandidate)?.name
              : undefined
          }
          onConfirmMove={confirmMove}
          onEndTurn={() => moves.endTurn()}
          onOpenTab={setSideTab}
          onShowResult={() => setResultOpen(true)}
        />
      </footer>
    </div>
  );
}
