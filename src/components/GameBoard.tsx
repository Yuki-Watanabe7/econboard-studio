import { useMemo, useState } from 'react';
import type { BoardProps } from 'boardgame.io/react';
import { getGameScenario } from '../game/scenarios';
import { countRemainingMonths } from '../game/rules/settlement';
import { getTurnActions } from '../game/rules/turnActions';
import { sampleItems } from '../game/sampleData';
import type { GameState, StationId } from '../game/types';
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
import { useDiceRoll, useInputLock, useMotionLevel, useTurnBanner } from './turn/hooks';
import { INPUT_LOCK_MS, rollTiming, turnBannerMs } from './turn/motion';
import { turnPhase, type TurnPhase } from './turn/phase';
import { TurnBanner } from './turn/TurnBanner';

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
 *
 * 手番の演出(サイコロが転がる・手番の切り替えを知らせる)は画面だけの状態で、出目や手番はゲーム層の値をそのまま使う。
 * サイコロが転がっている間は移動候補を出さず、出目が確定してから盤面と「移動先」パネルに候補を出す。
 * 主な操作は段階が替わった直後に少しの間受け付けず、連打による意図しない手番送りを防ぐ(useInputLock)。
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
  const [motionLevel, setMotionLevel] = useMotionLevel();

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
  // --- 手番の段階と演出 ---
  const timing = rollTiming(motionLevel, Math.max(1, G.lastDiceRolls.length));
  const dice = useDiceRoll(G.diceRollCount, timing.totalMs);
  const phase = turnPhase(G, dice.rolling);
  const actions = getTurnActions(G, sampleItems);
  const lock = useInputLock(
    `${currentPlayerId}|${G.turnNumber}|${phase}|${G.diceRollCount}`,
    INPUT_LOCK_MS,
  );
  const bannerMs = turnBannerMs(motionLevel);
  const banner = useTurnBanner(G.gameOver ? null : String(G.turnNumber), bannerMs);
  /** 盤面に候補を出し、行き先を選べる(サイコロが止まってから) */
  const choosing = phase === 'choose';
  // 破産したプレイヤーの駒は盤面から外す(プレイヤー一覧では灰色の駒で示す)
  const boardPlayers = useMemo(() => G.players.filter((p) => !p.status.bankrupt), [G.players]);
  const selectedCandidate =
    choosing && selectedStationId && G.reachableStationIds.includes(selectedStationId)
      ? selectedStationId
      : null;

  // 手番の段階が変わったらパネルを合わせる: 出目が確定したら「移動先」を開き、到着後は物件(なければショップ)を見せる
  const [prevView, setPrevView] = useState<{ phase: TurnPhase; rollCount: number }>({
    phase,
    rollCount: G.diceRollCount,
  });
  if (prevView.phase !== phase || prevView.rollCount !== G.diceRollCount) {
    setPrevView({ phase, rollCount: G.diceRollCount });
    // 振り直したら、前の出目の候補で選んでいた駅は選び直してもらう
    if (prevView.rollCount !== G.diceRollCount) setSelectedStationId(null);
    if (phase === 'choose') {
      setSideTab('move');
    } else if (phase === 'rolling') {
      // 転がっている間は開いているパネルをそのままにする(「移動先」は出目の確定を待つ表示になる)
    } else if (prevView.phase === 'choose' || prevView.phase === 'rolling') {
      setSideTab(
        phase !== 'arrived'
          ? null
          : propertiesHere.length > 0
            ? 'property'
            : atShop
              ? 'items'
              : null,
      );
    } else if (sideTab === 'move') {
      setSideTab(null);
    }
  }

  /** 主な操作は連打防止を通して送る(段階が替わった直後・送った直後の操作は捨てる) */
  const act = lock.run;
  const confirmMove = () => {
    if (selectedCandidate) act(() => moves.moveTo(selectedCandidate));
  };
  const triggerItem = (instanceId: string) => act(() => moves.useItem(instanceId));
  const rerollItems =
    phase === 'choose'
      ? actions.items.filter(
          (i) => i.availability.available && i.definition.effect.type === 'rerollDice',
        )
      : [];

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
    <div className="game-screen" data-scenario={scenario.id} data-motion={motionLevel}>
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
        motionLevel={motionLevel}
        onMotionChange={setMotionLevel}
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
          {banner.visible && phase === 'start' && currentPlayer && (
            <TurnBanner
              playerId={currentPlayer.id}
              playerName={currentPlayer.name}
              year={G.currentYear}
              month={G.currentMonth}
              stationName={currentStation?.name ?? ''}
              durationMs={bannerMs}
              onDismiss={banner.dismiss}
            />
          )}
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
          hiddenTabs={choosing || phase === 'rolling' ? [] : ['move']}
        >
          {sideTab === 'move' && choosing && (
            <MovePanel
              G={G}
              currentPlayerId={currentPlayerId}
              routeModel={routeModel}
              selectedStationId={selectedCandidate}
              onSelect={setSelectedStationId}
              onConfirm={confirmMove}
              rerollItems={rerollItems}
              onUseItem={triggerItem}
            />
          )}
          {sideTab === 'move' && phase === 'rolling' && (
            <section className="sheet-section move-rolling" aria-live="polite">
              <p>サイコロを振っています。出目が決まると、行き先の候補をここに出します。</p>
              <button type="button" className="button-secondary button-small" onClick={dice.skip}>
                すぐに出目を見る
              </button>
            </section>
          )}
          {sideTab === 'property' && (
            <PropertyList
              G={G}
              currentPlayerId={currentPlayerId}
              canBuy={!G.gameOver && G.turnStage === 'arrived'}
              onBuy={(propertyId) => act(() => moves.buyProperty(propertyId))}
            />
          )}
          {sideTab === 'items' && (
            <>
              <ShopPanel
                G={G}
                currentPlayerId={currentPlayerId}
                onBuy={(itemId) => act(() => moves.buyShopItem(itemId))}
              />
              <ItemPanel
                G={G}
                currentPlayerId={currentPlayerId}
                onUseItem={triggerItem}
                disabled={phase === 'rolling'}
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
          phase={phase}
          actions={actions}
          rollTiming={timing}
          locked={lock.locked}
          selectedStationName={
            selectedCandidate
              ? G.map.stations.find((st) => st.id === selectedCandidate)?.name
              : undefined
          }
          onRoll={() => {
            banner.dismiss();
            act(() => moves.rollAndMove());
          }}
          onUseItem={triggerItem}
          onSkipRoll={dice.skip}
          onConfirmMove={confirmMove}
          onEndTurn={() => act(() => moves.endTurn())}
          onOpenTab={setSideTab}
          onShowNearDestination={() =>
            setFocusRequest({
              stationId: G.currentDestinationStationId,
              nonce: (focusRequest?.nonce ?? 0) + 1,
              withNearbyCandidates: true,
            })
          }
          onShowResult={() => setResultOpen(true)}
        />
      </footer>
    </div>
  );
}
