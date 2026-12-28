import type { CSSProperties } from 'react';
import { PlayerPieceIcon } from '../art/PlayerPiece';
import { playerColor } from '../constants';

interface TurnBannerProps {
  playerId: string;
  playerName: string;
  year: number;
  month: number;
  stationName: string;
  /** 表示しておく時間。現れて消えるまでの動きをこの長さに合わせる */
  durationMs: number;
  onDismiss: () => void;
}

/**
 * 手番が替わったことを盤面の上部に短く知らせる帯。押すとすぐ閉じ、時間が来れば自動で消える。
 * 盤面の操作は妨げない(帯の外は押せる)。同じ内容は手番の操作部にも出すため、読み上げは操作部に任せる。
 */
export function TurnBanner({
  playerId,
  playerName,
  year,
  month,
  stationName,
  durationMs,
  onDismiss,
}: TurnBannerProps) {
  return (
    <div className="turn-banner-layer" aria-hidden="true">
      <div
        className="turn-banner"
        style={
          {
            '--player-color': playerColor(playerId),
            '--banner-ms': `${durationMs}ms`,
          } as CSSProperties
        }
        onClick={onDismiss}
      >
        <PlayerPieceIcon playerId={playerId} size={52} className="turn-banner-piece" />
        <span className="turn-banner-text">
          <span className="turn-banner-when">
            {year}年目 {month}月
          </span>
          <strong className="turn-banner-title">{playerName} の手番</strong>
          <span className="turn-banner-where">{stationName}から出発</span>
        </span>
      </div>
    </div>
  );
}
