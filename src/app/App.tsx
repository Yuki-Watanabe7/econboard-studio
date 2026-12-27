import { useState } from 'react';
import { Client } from 'boardgame.io/react';
import { EconBoardGame } from '../game/game';
import { listScenarios } from '../game/scenarios';
import { DEFAULT_GAME_SETUP, toInitialStateOptions, type GameSetup } from '../game/setup';
import { BrandLockup } from '../components/Brand';
import { GameBoard, type GameSession } from '../components/GameBoard';
import { SetupScreen } from '../components/SetupScreen';

const scenarios = listScenarios();

/** 選択した設定でローカル(ホットシート)クライアントを作る */
function createGameClient(setup: GameSetup, seed: string) {
  const options = toInitialStateOptions(setup);
  return Client({
    game: {
      ...EconBoardGame,
      seed,
      setup: (ctx) => EconBoardGame.setup!(ctx, options),
    },
    board: GameBoard,
    numPlayers: setup.numPlayers,
    debug: false,
  });
}

interface ActiveGame {
  session: GameSession;
  /** このゲーム専用の boardgame.io クライアント。開始のたびに作り直し、前回の状態を引き継がない */
  GameClient: ReturnType<typeof createGameClient>;
}

/** 乱数シードを自動で決める(UI 層のためゲームルールの純粋性には影響しない) */
function generateSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * エントリ画面。セットアップ画面でシナリオ・人数・年数を選び、ローカルクライアントを起動する。
 * ゲーム終了後(または途中で破棄して)セットアップに戻ると、前回の選択を残したまま次のゲームを始められる。
 * 終了画面の「同じ設定でもう一度」は、セットアップ画面を経ずに同じ選択で新しいゲームを始める。
 * `?scenario=<ID>` を付けて開くと、そのシナリオを選んだ状態で始まる。
 * boardgame.io 付属のデバッグパネルは使わず、`?debug=1` を付けたときだけ自前の DebugPanel を開けるようにする。
 */
export function App() {
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const requestedId = params.get('scenario');
  const debugEnabled = params.has('debug') && params.get('debug') !== '0';
  const [setup, setSetup] = useState<GameSetup>(() => ({
    ...DEFAULT_GAME_SETUP,
    scenarioId: scenarios.find((s) => s.id === requestedId)?.id ?? DEFAULT_GAME_SETUP.scenarioId,
  }));
  const [seed, setSeed] = useState('');
  const [game, setGame] = useState<ActiveGame | null>(null);

  if (requestedId !== null && !scenarios.some((s) => s.id === requestedId)) {
    return (
      <div className="title-screen title-screen--message">
        <div className="setup-card setup-card--message">
          <BrandLockup subtitle="経済ボードゲーム" />
          <p>指定されたシナリオが見つかりません。</p>
          <a className="button-primary" href={window.location.pathname}>
            セットアップ画面を開く
          </a>
        </div>
      </div>
    );
  }

  const start = () => {
    const session = { seed: seed.trim() || generateSeed(), startedAt: Date.now() };
    setGame({ session, GameClient: createGameClient(setup, session.seed) });
  };

  if (game === null) {
    return (
      <SetupScreen
        scenarios={scenarios}
        setup={setup}
        seed={seed}
        onChange={setSetup}
        onSeedChange={setSeed}
        onStart={start}
      />
    );
  }

  const { GameClient, session } = game;
  return (
    <GameClient
      session={session}
      debugEnabled={debugEnabled}
      onReplay={start}
      onExitToSetup={() => setGame(null)}
    />
  );
}
