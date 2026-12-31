import { useMemo, useState } from 'react';
import type { BoardProps } from 'boardgame.io/react';
import { getGameScenario } from '../game/scenarios';
import { findMovePath, findMovePaths } from '../game/rules/movement';
import { canSell } from '../game/rules/sales';
import { buildHoldings } from '../game/rules/holdings';
import { countRemainingMonths } from '../game/rules/settlement';
import {
  getPropertyActions,
  getShopActions,
  getTradeActions,
  getTurnActions,
} from '../game/rules/turnActions';
import { sampleItems, shopOffers } from '../game/sampleData';
import type { GameState, PlayerId, StationId } from '../game/types';
import { ActionDock } from './ActionDock';
import { HoldingsPanel } from './assets/HoldingsPanel';
import { SaleDialog } from './assets/SaleDialog';
import { StationProperties } from './assets/StationProperties';
import { DebugPanel } from './DebugPanel';
import { GameHeader } from './GameHeader';
import { EconomicNews } from './EconomicNews';
import { GameLog } from './GameLog';
import { GameOverPanel } from './GameOverPanel';
import { ItemPanel } from './ItemPanel';
import { buildRouteModel } from './map/routeModel';
import { travelStepCost } from './map/travel';
import { MapStage, type FocusRequest } from './MapStage';
import { MovePanel } from './MovePanel';
import { PlayerSummary } from './PlayerSummary';
import { PropertyList } from './PropertyList';
import {
  awaitingVictory,
  feedHighlights,
  feedTiming,
  heldDestination,
  revealedLogLimit,
} from './results/feed';
import { ResultFeed } from './results/ResultFeed';
import { useResultFeed } from './results/useResultFeed';
import { ShopPanel } from './ShopPanel';
import { SoundControl } from './sound/SoundControl';
import { useBoardSound } from './sound/useBoardSound';
import { SidePanel, type SideTab } from './SidePanel';
import { TradePanel } from './TradePanel';
import { getScenarioAppearance } from './scenery';
import {
  useDiceRoll,
  useInputLock,
  useMotionLevel,
  useTravel,
  useTurnBanner,
  type TravelPlanner,
} from './turn/hooks';
import { INPUT_LOCK_MS, rollTiming, turnBannerMs } from './turn/motion';
import { turnPhase, type TurnPhase } from './turn/phase';
import { detectTravel, travelTiming } from './turn/travel';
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
 * 上下の帯に出す。物件・資産・アイテム・トレード・ログは右のパネルで必要なときに開く。
 * boardgame.io の Client から G / ctx / moves を受け取って各部品に配り、状態の解釈・変更はゲーム層に委ねる。
 *
 * 手番の演出(サイコロが転がる・駒が経路を進む・手番の切り替えを知らせる)は画面だけの状態で、
 * 出目・経路・手番はゲーム層の値と移動ルールをそのまま使う。
 * サイコロが転がっている間は移動候補を出さず、出目が確定してから盤面と「移動先」パネルに候補を出す。
 * 候補を指す・選ぶと、出目の歩数ちょうどの合法な経路(rules/movement.ts の findMovePaths)を盤面に下見として出す。
 * 移動を確定すると moveTo は一度だけ送られ、到着と到着の効果はその時点で確定する。駒はその後で経路を進み、
 * 着くまでは移動前の状態を画面に見せる(所持金・ログ・目的地の変化を先に見せず、到着後の操作も受け付けない)。
 * 主な操作は段階が替わった直後に少しの間受け付けず、連打による意図しない手番送りを防ぐ(useInputLock)。
 *
 * 操作の結果(目的地の報酬・次の目的地・駅の効果・購入・取引・決算など)は、盤面上部の結果の帯に
 * ルールの解決順で1行ずつ見せる(components/results/)。帯は画面に見せている状態の変化から作るため、
 * 到着の結果は駒が着いてから出る。次の目的地の行を見せるまでは、ヘッダー・盤面の目的地は到着した駅のままにする。
 * 帯は操作を妨げず、見逃した結果はログで確かめられる。ゲームが終わったら、帯を見せ終えてから結果のダイアログを開く。
 *
 * 物件購入・ショップ・取引の可否と理由は rules/turnActions.ts、保有資産と物件の査定は rules/holdings.ts から得て、
 * 画面に見せている状態(移動中は移動前の状態)で計算する。購入・ショップ・取引の操作も連打防止を通す。
 * 資産パネルを開いている間は、見ているプレイヤーの物件がある駅を盤面で輪で囲む。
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
  /** 盤面・移動先パネルで指している候補(経路の下見に使う。選ぶとは別) */
  const [hoveredStationId, setHoveredStationId] = useState<StationId | null>(null);
  /** 「資産」パネルで保有物件を見ているプレイヤー(選んだ手番の間だけ。ほかは手番のプレイヤー) */
  const [holdingsView, setHoldingsView] = useState<{
    playerId: PlayerId;
    turnNumber: number;
  } | null>(null);
  const [motionLevel, setMotionLevel] = useMotionLevel();

  const [saleOpen, setSaleOpen] = useState(false);
  const currentPlayerId = ctx.currentPlayer;
  const scenario = getGameScenario(G);
  const appearance = getScenarioAppearance(scenario.id);
  const routeModel = useMemo(
    () => buildRouteModel(G.map, scenario.geography, appearance.lineStyles, appearance.lineStubs),
    [G.map, scenario.geography, appearance],
  );
  /** 同じ駅へ着く経路が複数あるとき、路線を乗り換えずまっすぐ進む経路を代表にする(表示だけの好み) */
  const stepCost = useMemo(() => travelStepCost(G.map, routeModel), [G.map, routeModel]);

  // --- 移動の演出 ---
  // 行き先へ移動した(moveTo が受け付けられた)ところで、下見と同じ経路を駒に進ませる
  const planTravel: TravelPlanner = (before, after) => {
    const move = detectTravel(before, after);
    if (!move) return null;
    const timing = travelTiming(motionLevel, move.steps);
    if (timing.totalMs <= 0) return null;
    const path = findMovePath(after.map, move.fromStationId, move.toStationId, move.steps, {
      stepCost,
    });
    return path ? { ...move, path, timing } : null;
  };
  const travelState = useTravel(G, planTravel);
  const travel = travelState.travel;
  /** 画面に見せる状態。駒が着くまでは移動前の状態を見せ、着いたらゲームの状態に合わせる */
  const shown = travel ? travel.before : G;
  const openSale =
    !travel && !G.pendingPayment && canSell(G, currentPlayerId)
      ? () => setSaleOpen(true)
      : undefined;

  // --- 結果の帯 ---
  const resultContext = useMemo(
    () => ({
      items: sampleItems,
      economicEvents: scenario.economicEvents,
      cashEvents: scenario.cashEvents,
    }),
    [scenario],
  );
  const feed = useResultFeed(shown, resultContext, feedTiming(motionLevel));
  const latestPanel = feed.panels[feed.panels.length - 1];
  const announcing = shown.gameOver && !awaitingVictory(latestPanel);
  const settling = latestPanel?.rows.some((row) => row.settlement);
  /** 次の目的地の行を見せるまでは、到着した駅を目的地として見せる */
  const previousDestinationId = heldDestination(feed.panels);
  const shownDestinationId = previousDestinationId ?? shown.currentDestinationStationId;
  const logLimit = revealedLogLimit(feed.panels);
  const shownLogs = useMemo(
    () => (logLimit === null ? shown.logs : shown.logs.filter((log) => log.id <= logLimit)),
    [shown.logs, logLimit],
  );
  // 決算などに続く発表を、経済タブや予兆の印で先に明かさない。
  const pendingNews =
    logLimit !== null && shown.logs.some((e) => e.id > logLimit && e.type === 'economy');
  const highlights = useMemo(() => feedHighlights(feed.panels), [feed.panels]);

  const currentPlayer = shown.players.find((p) => p.id === currentPlayerId);
  const destinationStation = shown.map.stations.find((s) => s.id === shownDestinationId);
  const currentStation = shown.map.stations.find((s) => s.id === currentPlayer?.currentStationId);
  const propertiesHere = shown.properties.filter((p) => p.stationId === currentStation?.id);
  const atShop =
    !shown.gameOver && shown.turnStage === 'arrived' && currentStation?.stationType === 'shop';

  // --- 物件・資産・ショップ・トレード(画面に見せている状態で判定し、駒が着くまでは到着後の操作を出さない) ---
  const propertyActions = getPropertyActions(shown);
  const shopActions = getShopActions(shown, sampleItems, shopOffers);
  const tradeActions = getTradeActions(shown);
  const holdings = useMemo(() => buildHoldings(shown), [shown]);
  const playerNamesKey = shown.players.map((p) => p.name).join('\n');
  const playerNames = useMemo(
    () => new Map(shown.players.map((p) => [p.id, p.name])),
    // 名前が変わったときだけ作り直す(所持金の変化で盤面の駅を描き直さないため)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playerNamesKey],
  );
  const holdingsPlayerId =
    holdingsView && holdingsView.turnNumber === shown.turnNumber
      ? holdingsView.playerId
      : currentPlayerId;
  const openHoldings = (playerId: PlayerId) => {
    setHoldingsView({ playerId, turnNumber: shown.turnNumber });
    setSideTab('assets');
  };
  const showStation = (stationId: StationId) =>
    setFocusRequest({ stationId, nonce: (focusRequest?.nonce ?? 0) + 1 });
  // --- 手番の段階と演出 ---
  const timing = rollTiming(motionLevel, Math.max(1, G.lastDiceRolls.length));
  const dice = useDiceRoll(G.diceRollCount, timing.totalMs);
  const phase = turnPhase(G, dice.rolling, travel !== null);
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
  const boardPlayers = useMemo(
    () => shown.players.filter((p) => !p.status.bankrupt),
    [shown.players],
  );
  const selectedCandidate =
    choosing && selectedStationId && G.reachableStationIds.includes(selectedStationId)
      ? selectedStationId
      : null;
  const hoveredCandidate =
    choosing && hoveredStationId && G.reachableStationIds.includes(hoveredStationId)
      ? hoveredStationId
      : null;

  // 候補ごとの経路(出目の歩数ちょうどの合法な経路)。移動の演出も同じ経路を使う
  const fromStationId = currentPlayer?.currentStationId;
  const movePaths = useMemo(
    () =>
      choosing && fromStationId && G.lastDiceRoll
        ? findMovePaths(G.map, fromStationId, G.lastDiceRoll, { stepCost })
        : null,
    [choosing, fromStationId, G.lastDiceRoll, G.map, stepCost],
  );
  const sound = useBoardSound({
    shown,
    rolling: dice.rolling,
    travel,
    step: travelState.step,
    selected: selectedStationId,
    panel: latestPanel,
  });
  const previewTarget = hoveredCandidate ?? selectedCandidate;
  const previewPath = previewTarget ? (movePaths?.get(previewTarget) ?? null) : null;
  const routePreview = useMemo(
    () =>
      previewPath
        ? { stationIds: previewPath, tentative: previewTarget !== selectedCandidate }
        : null,
    [previewPath, previewTarget, selectedCandidate],
  );

  // 手番の段階が変わったらパネルを合わせる: 出目が確定したら「移動先」を開き、到着後は物件(なければショップ)を見せる
  const [prevView, setPrevView] = useState<{
    phase: TurnPhase;
    rollCount: number;
    steps: number | null;
  }>({
    phase,
    rollCount: G.diceRollCount,
    steps: G.lastDiceRoll,
  });
  if (
    prevView.phase !== phase ||
    prevView.rollCount !== G.diceRollCount ||
    prevView.steps !== G.lastDiceRoll
  ) {
    setPrevView({ phase, rollCount: G.diceRollCount, steps: G.lastDiceRoll });
    // 振り直し・歩数調整で同じ駅が候補に残っても、新しい経路を選び直す
    if (prevView.rollCount !== G.diceRollCount || prevView.steps !== G.lastDiceRoll)
      setSelectedStationId(null);
    setHoveredStationId(null);
    if (phase === 'choose') {
      setSideTab('move');
    } else if (phase === 'rolling') {
      // 転がっている間は開いているパネルをそのままにする(「移動先」は出目の確定を待つ表示になる)
    } else if (phase === 'moving') {
      // 移動中は地図を広く見せる(到着したら物件・ショップを開く)
      setSideTab(null);
    } else if (
      prevView.phase === 'choose' ||
      prevView.phase === 'rolling' ||
      prevView.phase === 'moving'
    ) {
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
  const triggerItem = (instanceId: string) =>
    act(() => {
      const item = actions.items.find((i) => i.instanceId === instanceId);
      moves.useItem(instanceId);
      if (item?.definition.effect.type === 'purchaseDiscount') setSideTab('property');
    });
  /** 移動の演出の間は、画面に見せている(移動前の)状態でアイテムの可否を示す */
  const shownItems = travel ? getTurnActions(shown, sampleItems).items : actions.items;
  const afterRollItems =
    phase === 'choose'
      ? actions.items.filter(
          (i) => i.availability.available && i.definition.usableTimings.includes('afterRoll'),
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

  // タブの印: 件数と、今できることがあるか(物件を買える・ショップで買える・取引の提案が届いている)
  const badges: Partial<Record<SideTab, { text: string; alert?: boolean }>> = {};
  if (propertiesHere.length > 0) {
    badges.property = {
      text: String(propertiesHere.length),
      alert: propertyActions.properties.some((p) => p.availability.available),
    };
  }
  const canShop = !!shopActions?.offers.some((o) => o.availability.available);
  if (currentPlayer && currentPlayer.inventory.length > 0) {
    badges.items = { text: String(currentPlayer.inventory.length), alert: canShop };
  } else if (atShop) {
    badges.items = { text: '店', alert: canShop };
  }
  if (!pendingNews && shown.economicState.forecast && !shown.gameOver) {
    badges.news = { text: '予兆', alert: true };
  }
  if (tradeActions.pending) badges.trade = { text: '!', alert: true };
  if (choosing)
    badges.move = { text: String(G.reachableStationIds.length), alert: !selectedCandidate };

  return (
    <div className="game-screen" data-scenario={scenario.id} data-motion={motionLevel}>
      {(shown.pendingPayment || (saleOpen && openSale)) && (
        <SaleDialog
          G={shown}
          locked={lock.locked}
          onCancel={() => setSaleOpen(false)}
          onConfirm={(ids) =>
            act(() => {
              moves.sellProperties(ids, shown.pendingPayment?.id ?? null);
              setSaleOpen(false);
            })
          }
        />
      )}
      <GameHeader
        scenarioName={scenario.name}
        gameLengthYears={shown.gameLengthYears}
        year={shown.currentYear}
        month={shown.currentMonth}
        remainingMonths={countRemainingMonths(shown)}
        turnNumber={shown.turnNumber}
        gameOver={shown.gameOver}
        destinationName={destinationStation?.name ?? ''}
        destinationReward={
          previousDestinationId || shown.gameOver ? null : shown.currentDestinationReward
        }
        destinationJustChanged={highlights.some((h) => h.tone === 'next')}
        latestLog={shownLogs[shownLogs.length - 1]}
        onFocusDestination={() =>
          setFocusRequest({
            stationId: shownDestinationId,
            nonce: (focusRequest?.nonce ?? 0) + 1,
          })
        }
        onOpenLog={() => setSideTab('log')}
        onToggleDebug={debugEnabled ? () => setDebugOpen(!debugOpen) : undefined}
        debugOpen={debugOpen}
        motionLevel={motionLevel}
        onMotionChange={setMotionLevel}
        soundControl={<SoundControl {...sound} />}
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
            properties={shown.properties}
            currentPlayerId={currentPlayerId}
            showTurn={!shown.gameOver}
            reachableStationIds={choosing ? G.reachableStationIds : []}
            destinationStationId={shownDestinationId}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
            onHoverStation={setHoveredStationId}
            focusRequest={focusRequest}
            routePreview={routePreview}
            travel={travel}
            highlights={highlights}
            ownerHighlightId={sideTab === 'assets' ? holdingsPlayerId : null}
            playerNames={playerNames}
            renderStationDetails={(stationId) => (
              <StationProperties G={shown} stationId={stationId} onShowHoldings={openHoldings} />
            )}
          />
          <div className="board-notices">
            <ResultFeed
              panels={announcing ? [] : feed.panels}
              motion={motionLevel}
              players={shown.players}
              onReveal={feed.reveal}
              onDismiss={feed.dismiss}
              onPause={feed.setPaused}
              onOpenLog={() => setSideTab('log')}
            />
            {!settling && banner.visible && phase === 'start' && currentPlayer && (
              <TurnBanner
                playerId={currentPlayer.id}
                playerName={currentPlayer.name}
                year={shown.currentYear}
                month={shown.currentMonth}
                stationName={currentStation?.name ?? ''}
                durationMs={bannerMs}
                onDismiss={banner.dismiss}
              />
            )}
          </div>
          {phase === 'over' && (
            <GameOverPanel
              G={G}
              scenarioName={scenario.name}
              session={session}
              skyline={appearance.skyline}
              // 優勝の行と同時に開く。「結果を見る」で途中の行を飛ばせる。
              open={resultOpen && announcing}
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
              selectedPath={selectedCandidate ? (movePaths?.get(selectedCandidate) ?? null) : null}
              onSelect={setSelectedStationId}
              onHover={setHoveredStationId}
              onConfirm={confirmMove}
              afterRollItems={afterRollItems}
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
              G={shown}
              currentPlayerId={currentPlayerId}
              actions={propertyActions}
              economicEvents={scenario.economicEvents}
              locked={lock.locked}
              onSell={openSale}
              onBuy={(propertyId) => act(() => moves.buyProperty(propertyId))}
              onShowHoldings={openHoldings}
            />
          )}
          {sideTab === 'assets' && (
            <HoldingsPanel
              G={shown}
              holdings={holdings}
              currentPlayerId={currentPlayerId}
              selectedPlayerId={holdingsPlayerId}
              onSell={openSale}
              onSelectPlayer={openHoldings}
              onShowStation={showStation}
              economicEvents={scenario.economicEvents}
            />
          )}
          {sideTab === 'items' && (
            <>
              <ShopPanel
                G={shown}
                currentPlayerId={currentPlayerId}
                shop={shopActions}
                locked={lock.locked}
                onBuy={(itemId) => act(() => moves.buyShopItem(itemId))}
              />
              <ItemPanel
                G={shown}
                currentPlayerId={currentPlayerId}
                items={shownItems}
                onUseItem={triggerItem}
                disabled={phase === 'rolling' || phase === 'moving'}
                locked={lock.locked}
              />
            </>
          )}
          {sideTab === 'trade' &&
            (phase === 'moving' ? (
              <p className="muted">移動中はトレードできません。到着するとまた使えます。</p>
            ) : (
              <TradePanel
                G={shown}
                currentPlayerId={currentPlayerId}
                trade={tradeActions}
                holdings={holdings}
                economicEvents={scenario.economicEvents}
                locked={lock.locked}
                onCreateOffer={(input) => act(() => moves.createTradeOffer(input))}
                onAccept={(offerId) => act(() => moves.acceptTradeOffer(offerId))}
                onReject={(offerId) => act(() => moves.rejectTradeOffer(offerId))}
              />
            ))}
          {sideTab === 'news' &&
            (pendingNews ? (
              <p className="muted">結果の帯で順に発表しています。</p>
            ) : (
              <EconomicNews state={shown} logs={shownLogs} />
            ))}
          {sideTab === 'log' && <GameLog state={shown} logs={shownLogs} />}
        </SidePanel>
      </div>

      <footer className="game-hud">
        <PlayerSummary
          G={shown}
          destinationId={shownDestinationId}
          currentPlayerId={currentPlayerId}
          changes={latestPanel?.changes}
          changeKey={latestPanel?.key}
          onOpenHoldings={openHoldings}
        />
        <ActionDock
          G={shown}
          currentPlayerId={currentPlayerId}
          phase={phase}
          actions={actions}
          propertyActions={propertyActions}
          pendingTrade={
            tradeActions.pending
              ? {
                  fromName: playerNames.get(tradeActions.pending.offer.fromPlayerId) ?? '',
                  toName: playerNames.get(tradeActions.pending.offer.toPlayerId) ?? '',
                }
              : undefined
          }
          rollTiming={timing}
          travel={
            travel
              ? {
                  toStationName:
                    G.map.stations.find((st) => st.id === travel.toStationId)?.name ?? '',
                  steps: travel.steps,
                  step: travelState.step,
                }
              : undefined
          }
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
          onSkipTravel={travelState.skip}
          onConfirmMove={confirmMove}
          onEndTurn={() => act(() => moves.endTurn())}
          onOpenTab={setSideTab}
          onShowNearDestination={() =>
            setFocusRequest({
              stationId: shownDestinationId,
              nonce: (focusRequest?.nonce ?? 0) + 1,
              withNearbyCandidates: true,
            })
          }
          onShowResult={() => {
            feed.clear();
            setResultOpen(true);
          }}
        />
      </footer>
    </div>
  );
}
