import type { Player, StationId } from '../game/types';
import { pieceStyle } from './art/pieces';
import { PlayerPiece } from './art/PlayerPiece';
import type { StationPieces } from './map/pieces';
import type { Point } from './scenery/geometry';

interface PieceLayerProps {
  /** 駅ごとの駒の並び(map/pieces.ts の layoutPieces) */
  groups: StationPieces[];
  stationPositions: Map<StationId, Point>;
  players: Pick<Player, 'id' | 'name'>[];
  /** 駒の倍率(map/viewport.ts の pieceScale)。groups の座標はこの倍率を掛ける前の値 */
  scale: number;
}

/**
 * 盤面の駒の層(駅・駅名より手前)。駅ごとに台(ホーム)と柱を描き、その上に駒を並べる。
 * 駒はプレイヤー ID をキーにして駅の入れ子にせず並べるため、駅を移っても同じ要素のまま位置だけが変わる
 * (移動アニメーションでは、この位置を経路に沿って動かせばよい)。
 */
export function PieceLayer({ groups, stationPositions, players, scale }: PieceLayerProps) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const pieces = groups.flatMap((group) => {
    const at = stationPositions.get(group.stationId);
    return at ? group.slots.map((slot) => ({ slot, at })) : [];
  });
  return (
    <g className="piece-layer">
      {groups.map((group) => {
        const at = stationPositions.get(group.stationId);
        if (!at) return null;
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
      {[...pieces]
        // 手番の駒を最後に描いて手前に出す
        .sort((a, b) => Number(a.slot.active) - Number(b.slot.active))
        .map(({ slot, at }) => {
          const x = at.x + slot.x * scale;
          const y = at.y + slot.y * scale;
          const name = names.get(slot.playerId) ?? slot.playerId;
          return (
            <g
              key={slot.playerId}
              className={`map-piece ${slot.active ? 'map-piece--active' : ''}`}
              data-player-id={slot.playerId}
              transform={`translate(${x} ${y}) scale(${scale * slot.scale})`}
            >
              <title>{`${name}の駒(${pieceStyle(slot.playerId).modelLabel})${slot.active ? '・手番' : ''}`}</title>
              <g className="map-piece-body">
                <PlayerPiece playerId={slot.playerId} highlighted={slot.active} />
              </g>
            </g>
          );
        })}
    </g>
  );
}
