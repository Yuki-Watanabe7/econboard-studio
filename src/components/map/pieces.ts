import type { Player, StationId } from '../../game/types';
import { PIECE_BOUNDS } from '../art/pieces';
import type { Box } from './labels';

/**
 * 盤面の駒の並べ方。DOM に依存しない純粋関数。
 * 駒は駅マークの上に置いた細い台(ホーム)に、プレイヤー番号の順で左から並べる。
 * 手番が替わっても並び順は変えず(位置で見分けられるように)、手番の駒だけを大きくする。
 * 座標は駅の中心を原点とし、引いた表示で駅マークを大きくする倍率(markScale)を掛ける前の値。
 */

/** 手番の駒の大きさ(駒の原寸 = 1) */
export const ACTIVE_PIECE_SCALE = 1.1;
/** 手番ではない駒の大きさ */
export const IDLE_PIECE_SCALE = 0.85;
/** 駒どうしの間隔(白い縁取りの外側どうし) */
export const PIECE_GAP = 1;
/** 駅マークの上端から台までの柱の長さ */
export const STEM_LENGTH = 6;
export const PLATFORM_HEIGHT = 3.5;
/** 台の左右の張り出し */
const PLATFORM_OVERHANG = 3;

export interface PieceSlot {
  playerId: string;
  /** 駒の足元(下辺の中央) */
  x: number;
  y: number;
  /** 駒の大きさ(駒の原寸 = 1) */
  scale: number;
  active: boolean;
}

export interface StationPieces {
  stationId: StationId;
  slots: PieceSlot[];
  /** 駒が並ぶ台 */
  platform: Box;
  /** 駅マークの上端から台の下端までの柱 */
  stem: { top: number; bottom: number };
  /** 駒と台をまとめて囲む箱(駅名ラベルを重ねない範囲) */
  box: Box;
}

function byPlayerNumber(a: string, b: string): number {
  return Number(a) - Number(b) || a.localeCompare(b);
}

/** 1つの駅にいる駒の並び。playerIds は順不同でよい */
export function layoutStationPieces(
  stationId: StationId,
  playerIds: string[],
  /** 手番のプレイヤー(null なら手番の駒を目立たせない) */
  currentPlayerId: string | null,
  stationRadius: number,
): StationPieces {
  const ordered = [...playerIds].sort(byPlayerNumber);
  const scales = ordered.map((id) =>
    id === currentPlayerId ? ACTIVE_PIECE_SCALE : IDLE_PIECE_SCALE,
  );
  const widths = scales.map((s) => PIECE_BOUNDS.width * s);
  const total = widths.reduce((sum, w) => sum + w, 0) + PIECE_GAP * Math.max(0, ordered.length - 1);
  const platformBottom = -(stationRadius + STEM_LENGTH);
  const feet = platformBottom - PLATFORM_HEIGHT;

  let cursor = -total / 2;
  const slots = ordered.map((playerId, i) => {
    const x = cursor + widths[i] / 2;
    cursor += widths[i] + PIECE_GAP;
    return { playerId, x, y: feet, scale: scales[i], active: playerId === currentPlayerId };
  });

  const platform = {
    x: -total / 2 - PLATFORM_OVERHANG,
    y: feet,
    width: total + PLATFORM_OVERHANG * 2,
    height: PLATFORM_HEIGHT,
  };
  const top = feet + PIECE_BOUNDS.y * Math.max(...scales, IDLE_PIECE_SCALE);
  return {
    stationId,
    slots,
    platform,
    stem: { top: platformBottom, bottom: -stationRadius },
    box: { x: platform.x, y: top, width: platform.width, height: -stationRadius - top },
  };
}

/**
 * 盤面に出す全プレイヤーの駒を駅ごとにまとめて並べる(駅の順は最初に現れた順)。
 * players には盤面に出すプレイヤーだけを渡す(破産者は呼び出し側で除く)。
 */
export function layoutPieces(
  players: Pick<Player, 'id' | 'currentStationId'>[],
  currentPlayerId: string | null,
  radiusOf: (stationId: StationId) => number,
): StationPieces[] {
  const byStation = new Map<StationId, string[]>();
  for (const player of players) {
    const list = byStation.get(player.currentStationId) ?? [];
    list.push(player.id);
    byStation.set(player.currentStationId, list);
  }
  return [...byStation].map(([stationId, ids]) =>
    layoutStationPieces(stationId, ids, currentPlayerId, radiusOf(stationId)),
  );
}
