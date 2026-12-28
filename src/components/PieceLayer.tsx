import type { Player, StationId } from '../game/types';
import { PIECE_BOUNDS, pieceStyle } from './art/pieces';
import { PlayerPiece } from './art/PlayerPiece';
import { ACTIVE_PIECE_SCALE, type StationPieces } from './map/pieces';
import type { Point } from './scenery/geometry';

/** 移動中の駒(駅の台を離れて経路の上にいる) */
export interface TravelingPiece {
  playerId: string;
  /** 経路の上の位置(地図座標) */
  point: Point;
  /** 進んでいる向き(長さ1) */
  heading: Point;
  /** 到着駅までの残りの駅数(0 なら到着) */
  remaining: number;
}

interface PieceLayerProps {
  /** 駅ごとの駒の並び(map/pieces.ts の layoutPieces)。移動中の駒は含めない */
  groups: StationPieces[];
  stationPositions: Map<StationId, Point>;
  players: Pick<Player, 'id' | 'name'>[];
  /** 駒の倍率(map/viewport.ts の pieceScale)。groups の座標はこの倍率を掛ける前の値 */
  scale: number;
  /** 移動の演出の最中の駒(手番の駒) */
  traveler?: TravelingPiece | null;
  /** 目的地に着いて喜んでいる駒(結果の帯が目的地到着の行を見せている間) */
  celebratePlayerIds?: string[];
}

/** 移動中の駒の足元を線路からどれだけ下げるか(駒の座標)。車体の下の方を線路が通り、線路の上を走って見える */
const RIDE_DROP = 6;
/** 進む向きへ車体を傾ける最大の角度(度) */
const MAX_LEAN = 7;

interface PieceEntry {
  playerId: string;
  x: number;
  y: number;
  scale: number;
  active: boolean;
  travel?: { lean: number; remaining: number };
}

/**
 * 盤面の駒の層(駅・駅名より手前)。駅ごとに台(ホーム)と柱を描き、その上に駒を並べる。
 * 駒はプレイヤー ID をキーにして駅の入れ子にせず並べるため、駅を移っても同じ要素のまま位置だけが変わる。
 * 移動の演出の最中は、その駒だけを台から外して経路の上に置き、残りの駅数の吹き出しを添える。
 */
export function PieceLayer({
  groups,
  stationPositions,
  players,
  scale,
  traveler,
  celebratePlayerIds = [],
}: PieceLayerProps) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const entries: PieceEntry[] = groups.flatMap((group) => {
    const at = stationPositions.get(group.stationId);
    if (!at) return [];
    return group.slots
      .filter((slot) => slot.playerId !== traveler?.playerId)
      .map((slot) => ({
        playerId: slot.playerId,
        x: at.x + slot.x * scale,
        y: at.y + slot.y * scale,
        scale: scale * slot.scale,
        active: slot.active,
      }));
  });
  if (traveler) {
    entries.push({
      playerId: traveler.playerId,
      x: traveler.point.x,
      y: traveler.point.y + RIDE_DROP * scale,
      scale: scale * ACTIVE_PIECE_SCALE,
      active: true,
      travel: { lean: traveler.heading.x * MAX_LEAN, remaining: traveler.remaining },
    });
  }
  // 手番の駒(移動中の駒はさらに後)を最後に描いて手前に出す
  const order = (entry: PieceEntry) => (entry.travel ? 2 : entry.active ? 1 : 0);
  entries.sort((a, b) => order(a) - order(b));

  return (
    <g className="piece-layer">
      {groups.map((group) => {
        const at = stationPositions.get(group.stationId);
        const slots = group.slots.filter((slot) => slot.playerId !== traveler?.playerId);
        if (!at || slots.length === 0) return null;
        return (
          <g
            key={group.stationId}
            className="piece-stand"
            transform={`translate(${at.x} ${at.y}) scale(${scale})`}
          >
            <line y1={group.stem.bottom} y2={group.stem.top} className="piece-stem" />
            <rect {...group.platform} rx={group.platform.height / 2} className="piece-platform" />
          </g>
        );
      })}
      {entries.map((entry) => {
        const name = names.get(entry.playerId) ?? entry.playerId;
        const classes = [
          'map-piece',
          entry.active && 'map-piece--active',
          entry.travel && 'map-piece--traveling',
          !entry.travel && celebratePlayerIds.includes(entry.playerId) && 'map-piece--celebrate',
        ]
          .filter(Boolean)
          .join(' ');
        const status = entry.travel
          ? entry.travel.remaining > 0
            ? `・移動中(あと${entry.travel.remaining}駅)`
            : '・到着'
          : entry.active
            ? '・手番'
            : '';
        return (
          <g
            key={entry.playerId}
            className={classes}
            data-player-id={entry.playerId}
            transform={`translate(${entry.x} ${entry.y}) scale(${entry.scale})`}
          >
            <title>{`${name}の駒(${pieceStyle(entry.playerId).modelLabel})${status}`}</title>
            <g transform={entry.travel ? `rotate(${entry.travel.lean.toFixed(2)})` : undefined}>
              <g className="map-piece-body">
                <PlayerPiece playerId={entry.playerId} highlighted={entry.active} />
              </g>
            </g>
            {entry.travel && (
              <g className="travel-bubble" transform={`translate(0 ${PIECE_BOUNDS.y - 9})`}>
                <rect x={-17} y={-8} width={34} height={14} rx={7} />
                <text y={2.6} textAnchor="middle">
                  {entry.travel.remaining > 0 ? `あと${entry.travel.remaining}` : '到着'}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
