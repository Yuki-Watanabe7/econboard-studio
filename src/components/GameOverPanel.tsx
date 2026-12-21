import { useState } from 'react';
import { summarizePlayRecords } from '../game/rules/playRecord';
import type { GameState } from '../game/types';
import type { GameSession } from './GameBoard';
import { playerColor } from './constants';

interface GameOverPanelProps {
  G: GameState;
  scenarioName: string;
  session: GameSession;
  onExitToSetup: () => void;
}

/** 経過ミリ秒を「12分34秒」形式にする */
function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}分${totalSeconds % 60}秒`;
}

/**
 * ゲーム終了時の勝者・最終ランキングと、比較試遊の記録に使う数値の表示。
 * プレイ時間はこのパネルが表示された時刻(= ゲーム終了時)までの実時間で、中断も含む。
 */
export function GameOverPanel({ G, scenarioName, session, onExitToSetup }: GameOverPanelProps) {
  const [endedAt] = useState(() => Date.now());
  const winnerNames = G.winnerPlayerIds
    .map((id) => G.players.find((p) => p.id === id)?.name ?? id)
    .join(' と ');
  const records = new Map(summarizePlayRecords(G).map((r) => [r.playerId, r]));

  return (
    <section className="panel panel--game-over">
      <h2>ゲーム終了</h2>
      <p className="winner-line">
        優勝: <strong>{winnerNames}</strong>
        {G.winnerPlayerIds.length > 1 && '(同率優勝)'}
      </p>
      <ol className="final-ranking">
        {G.finalRanking.map((entry) => {
          const player = G.players.find((p) => p.id === entry.playerId);
          const record = records.get(entry.playerId);
          return (
            <li key={entry.playerId} className="final-ranking-row">
              <span className="final-rank">{entry.rank}位</span>
              <span
                className="player-dot"
                style={{ backgroundColor: playerColor(entry.playerId) }}
              />
              <span className="player-name">{player?.name ?? entry.playerId}</span>
              {entry.bankrupt && <span className="bankrupt-badge">破産(脱落)</span>}
              {record && (
                <span className="muted">
                  目的地到着 {record.destinationArrivals}回・物件購入 {record.propertyPurchases}件
                </span>
              )}
              <span className="final-net-worth">総資産 {entry.netWorth.toLocaleString()}G</span>
            </li>
          );
        })}
      </ol>
      <p className="play-record muted">
        {scenarioName}・{G.players.length}人・全{G.gameLengthYears}年 / シード {session.seed} /
        プレイ時間 {formatDuration(endedAt - session.startedAt)}(開始から終了までの実時間)
      </p>
      <div className="button-row">
        <button type="button" onClick={onExitToSetup}>
          セットアップに戻る
        </button>
      </div>
    </section>
  );
}
