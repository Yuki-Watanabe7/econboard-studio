import { useState, type CSSProperties } from 'react';
import { summarizePlayRecords } from '../game/rules/playRecord';
import type { GameState } from '../game/types';
import type { GameSession } from './GameBoard';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';
import { Skyline, type SkylineFeatures } from './scenery/common';

interface GameOverPanelProps {
  G: GameState;
  scenarioName: string;
  session: GameSession;
  skyline: SkylineFeatures;
  /** false の間は描かない(閉じても終了時刻を保つため、ゲーム終了後は常にマウントしておく) */
  open: boolean;
  /** 同じ設定で新しいゲームを始める */
  onReplay: () => void;
  onExitToSetup: () => void;
  /** 結果を閉じて最終盤面を見る */
  onClose: () => void;
}

/** 経過ミリ秒を「12分34秒」形式にする */
function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}分${totalSeconds % 60}秒`;
}

/**
 * ゲーム終了時の勝者・最終ランキングと、比較試遊の記録に使う数値の表示(盤面に重ねるダイアログ)。
 * プレイ時間はこのパネルが最初に表示された時刻(= ゲーム終了時)までの実時間で、中断も含む。
 */
export function GameOverPanel({
  G,
  scenarioName,
  session,
  skyline,
  open,
  onReplay,
  onExitToSetup,
  onClose,
}: GameOverPanelProps) {
  const [endedAt] = useState(() => Date.now());
  if (!open) return null;
  const winnerNames = G.winnerPlayerIds
    .map((id) => G.players.find((p) => p.id === id)?.name ?? id)
    .join(' と ');
  const records = new Map(summarizePlayRecords(G).map((r) => [r.playerId, r]));

  return (
    <div className="modal-backdrop">
      <section className="result-dialog" role="dialog" aria-modal="true" aria-label="ゲーム終了">
        <div className="result-hero">
          <Skyline seed={`result-${scenarioName}`} features={skyline} />
          <div className="result-hero-text">
            <span className="result-kicker">ゲーム終了</span>
            <p className="winner-line">
              <Icon name="crown" size={26} />
              優勝 <strong>{winnerNames}</strong>
              {G.winnerPlayerIds.length > 1 && '(同率優勝)'}
            </p>
          </div>
        </div>
        <ol className="final-ranking">
          {G.finalRanking.map((entry) => {
            const player = G.players.find((p) => p.id === entry.playerId);
            const record = records.get(entry.playerId);
            return (
              <li
                key={entry.playerId}
                className={`final-ranking-row ${entry.rank === 1 ? 'is-winner' : ''}`}
                style={{ '--player-color': playerColor(entry.playerId) } as CSSProperties}
              >
                <span className="final-rank">{entry.rank}位</span>
                <PlayerPieceIcon playerId={entry.playerId} retired={entry.bankrupt} size={30} />
                <span className="final-player">
                  <span className="player-name">{player?.name ?? entry.playerId}</span>
                  {record && (
                    <span className="final-record">
                      目的地到着 {record.destinationArrivals}回・物件購入 {record.propertyPurchases}
                      件
                    </span>
                  )}
                </span>
                {entry.bankrupt && <span className="bankrupt-badge">破産(脱落)</span>}
                <span className="final-net-worth">
                  <span className="figure-label">総資産</span>
                  {formatMoney(entry.netWorth)}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="play-record">
          <Icon name="clock" size={15} />
          {scenarioName}・{G.players.length}人・全{G.gameLengthYears}年 / シード {session.seed} /
          プレイ時間 {formatDuration(endedAt - session.startedAt)}(開始から終了までの実時間)
        </p>
        <div className="result-actions">
          <button type="button" className="button-primary" onClick={onReplay}>
            <Icon name="replay" />
            同じ設定でもう一度
          </button>
          <button type="button" className="button-secondary" onClick={onExitToSetup}>
            セットアップに戻る
          </button>
          <button type="button" className="button-ghost" onClick={onClose}>
            <Icon name="map" />
            盤面を見る
          </button>
        </div>
      </section>
    </div>
  );
}
