import { useMemo, useState } from 'react';
import { Client } from 'boardgame.io/react';
import { scenarioDefinitions } from '../game/data/scenarios';
import { EconBoardGame } from '../game/game';
import { GameBoard } from '../components/GameBoard';

/**
 * エントリ画面。人数選択後にローカル(ホットシート)クライアントを起動する。
 * boardgame.io 付属のデバッグパネルは使わず、自前の DebugPanel を使う。
 */
export function App() {
  const [numPlayers, setNumPlayers] = useState<number | null>(null);

  const requestedId = new URLSearchParams(window.location.search).get('scenario');
  const scenario = scenarioDefinitions.find((s) => s.id === requestedId);

  const GameClient = useMemo(() => {
    if (numPlayers === null) return null;
    return Client({
      game: scenario
        ? {
            ...EconBoardGame,
            setup: (ctx) => EconBoardGame.setup!(ctx, { scenarioId: scenario.id }),
          }
        : EconBoardGame,
      board: GameBoard,
      numPlayers,
      debug: false,
    });
  }, [numPlayers, scenario]);

  if (requestedId !== null && !scenario) {
    return (
      <div className="setup-screen">
        <p>指定されたシナリオが見つかりません。</p>
        <a href={window.location.pathname}>通常のゲームを開く</a>
      </div>
    );
  }

  if (GameClient === null) {
    return (
      <div className="setup-screen">
        <h1>EconBoard Studio</h1>
        <p>編集可能な経済ボードゲーム基盤(開発版)</p>
        <p>プレイ人数を選んでください</p>
        <div className="setup-buttons">
          {[2, 3, 4].map((n) => (
            <button key={n} onClick={() => setNumPlayers(n)}>
              {n}人でプレイ
            </button>
          ))}
        </div>
      </div>
    );
  }

  return <GameClient />;
}
