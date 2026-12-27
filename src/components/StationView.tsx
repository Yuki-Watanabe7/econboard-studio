import type { FocusEvent, KeyboardEvent } from 'react';
import type { Player, Station } from '../game/types';
import { playerColor } from './constants';
import type { PlacedLabel } from './map/labels';
import { markerKind, markerRadius } from './map/markers';
import { StationMark } from './StationMark';

interface StationViewProps {
  station: Station;
  /** 引いた表示で駅マークを大きくする倍率 */
  markScale: number;
  /** 駅名の位置。undefined なら駅名を出さない(混み合う縮尺のとき。マークと説明文は残す) */
  label?: PlacedLabel;
  fontSize: number;
  /** 移動先を選んでいる最中か */
  choosing: boolean;
  isCandidate: boolean;
  /** 選択中(移動先の候補として見ている駅、または情報を表示中の駅) */
  isSelected: boolean;
  isDestination: boolean;
  playersHere: Player[];
  currentPlayerId: string;
  /** 読み上げ・ツールチップ用の説明(種別・物件数など) */
  description: string;
  onSelect?: (stationId: string) => void;
  onFocusCandidate?: (stationId: string, event: FocusEvent) => void;
}

/**
 * SVG 上の駅1つ。重なりやすい印は半径を変えて同心円に分ける:
 * 駅マーク → 目的地(朱の輪と旗) → 移動候補・選択中(青の輪) → 駒(マークの上)。
 * 移動先の選択中は候補以外を薄くし、操作対象から外す(誤選択の防止)。
 */
export function StationView({
  station,
  markScale,
  label,
  fontSize,
  choosing,
  isCandidate,
  isSelected,
  isDestination,
  playersHere,
  currentPlayerId,
  description,
  onSelect,
  onFocusCandidate,
}: StationViewProps) {
  const { x, y } = station.position;
  const kind = markerKind(station);
  const radius = markerRadius(station);
  const muted = choosing && !isCandidate;
  const interactive = choosing && isCandidate && onSelect !== undefined;
  const classes = [
    'station',
    `station--${kind}`,
    isCandidate && 'station--candidate',
    isSelected && 'station--selected',
    muted && 'station--muted',
  ]
    .filter(Boolean)
    .join(' ');

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect?.(station.id);
    }
  };

  // 手番プレイヤーの駒を中央に大きく置き、他の駒を左右に並べる
  const current = playersHere.find((p) => p.id === currentPlayerId);
  const others = playersHere.filter((p) => p.id !== currentPlayerId);
  const tokenY = -(radius + 17);

  return (
    <g
      className={classes}
      transform={`translate(${x} ${y})`}
      data-station-id={station.id}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? isSelected : undefined}
      aria-label={interactive ? `移動候補 ${station.name}(${description})` : undefined}
      onKeyDown={interactive ? handleKeyDown : undefined}
      onFocus={interactive ? (event) => onFocusCandidate?.(station.id, event) : undefined}
    >
      <title>{`${station.name}(${description})`}</title>
      <g transform={markScale === 1 ? undefined : `scale(${markScale})`}>
        <g className="station-marks">
          {isCandidate && (
            <>
              <circle r={radius + 13} className="station-halo" />
              <circle r={radius + 9} className="station-candidate-ring" />
              {isSelected && <circle r={radius + 18} className="station-selected-outer" />}
            </>
          )}
          {isSelected && !isCandidate && <circle r={radius + 9} className="station-inspect-ring" />}
          <StationMark kind={kind} hasProperties={station.propertyIds.length > 0} />
        </g>
        {isDestination && (
          <g className="station-destination">
            <circle r={radius + 4.5} className="station-destination-ring" />
            <line x1={radius * 0.7} y1={-radius * 0.7} x2={radius * 0.7} y2={-radius * 0.7 - 24} />
            <path
              d={`M${radius * 0.7} ${-radius * 0.7 - 24} q 9 -3 18 1.5 v 10 q -9 -4.5 -18 -1.5 z`}
              className="station-destination-cloth"
            />
          </g>
        )}
        {current && (
          <g className="player-pin" transform={`translate(0 ${tokenY})`}>
            <path d="M-5 7 L0 15 L5 7 Z" fill={playerColor(current.id)} />
            <circle r={10.5} className="player-token" fill={playerColor(current.id)} />
            <text y={4} textAnchor="middle" className="player-token-number">
              {Number(current.id) + 1}
            </text>
          </g>
        )}
        {others.map((player, i) => {
          const side = i % 2 === 0 ? 1 : -1;
          const step = Math.floor(i / 2) + 1;
          const dx = current ? side * (step * 17 + 2) : (i - (others.length - 1) / 2) * 17;
          return (
            <g key={player.id} transform={`translate(${dx} ${tokenY + (current ? 3 : 0)})`}>
              <circle r={8} className="player-token" fill={playerColor(player.id)} />
              <text
                y={3.5}
                textAnchor="middle"
                className="player-token-number player-token-number--small"
              >
                {Number(player.id) + 1}
              </text>
            </g>
          );
        })}
      </g>
      {label && (
        <text
          x={label.x - x}
          y={label.y - y}
          textAnchor={label.anchor}
          className="station-name"
          style={{ fontSize }}
        >
          {station.name}
        </text>
      )}
    </g>
  );
}
