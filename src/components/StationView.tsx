import type { Player, Station } from '../game/types';
import { STATION_TYPE_STYLES, playerColor } from './constants';

interface StationViewProps {
  station: Station;
  playersHere: Player[];
  isReachable: boolean;
  isCurrentPlayerHere: boolean;
  /** 手番プレイヤーの色(現在地の輪に使う) */
  currentPlayerColor?: string;
  isDestination: boolean;
  onClick?: (stationId: string) => void;
}

/**
 * SVG 上の駅1つ(駅マーク + 駅名 + プレイヤー駒)。
 * 通常駅は白い円、効果のある駅は種別色の円と記号で表す。駅名は地図の地色で縁取って背景から浮かせる。
 */
export function StationView({
  station,
  playersHere,
  isReachable,
  isCurrentPlayerHere,
  currentPlayerColor,
  isDestination,
  onClick,
}: StationViewProps) {
  const { x, y } = station.position;
  const typeStyle =
    station.stationType === 'normal' ? null : STATION_TYPE_STYLES[station.stationType];

  return (
    <g
      className={`station ${isReachable ? 'station--reachable' : ''}`}
      onClick={isReachable && onClick ? () => onClick(station.id) : undefined}
      role={isReachable ? 'button' : undefined}
      tabIndex={isReachable ? 0 : undefined}
      aria-label={isReachable ? station.name + 'に移動' : undefined}
      onKeyDown={
        isReachable && onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick(station.id);
              }
            }
          : undefined
      }
    >
      {isReachable && (
        <>
          <circle cx={x} cy={y} r={27} className="station-halo" />
          <circle cx={x} cy={y} r={22} className="station-halo-ring" />
        </>
      )}
      {isDestination && <circle cx={x} cy={y} r={25} className="station-destination-glow" />}
      {isCurrentPlayerHere && (
        <circle
          cx={x}
          cy={y}
          r={21}
          className="station-current-ring"
          style={{ stroke: currentPlayerColor }}
        />
      )}
      <circle
        cx={x}
        cy={y}
        r={16}
        className="station-disc"
        style={typeStyle ? { fill: typeStyle.color } : undefined}
      />
      {typeStyle && (
        <text x={x} y={y + 5} textAnchor="middle" className="station-glyph">
          {typeStyle.glyph}
        </text>
      )}
      {isDestination && (
        <>
          <circle cx={x} cy={y} r={21} className="station-destination-ring" />
          <g className="station-destination-flag">
            <line x1={x + 17} y1={y - 13} x2={x + 17} y2={y - 38} />
            <path
              d={`M${x + 17} ${y - 38} q 9 -3 18 1.5 v 10 q -9 -4.5 -18 -1.5 z`}
              className="station-destination-cloth"
            />
          </g>
        </>
      )}
      <text x={x} y={y + 34} textAnchor="middle" className="station-name">
        {station.name}
      </text>
      {playersHere.map((player, i) => (
        <circle
          key={player.id}
          cx={x - 12 + i * 9}
          cy={y - 23}
          r={6.5}
          className="player-token"
          fill={playerColor(player.id)}
        />
      ))}
    </g>
  );
}
