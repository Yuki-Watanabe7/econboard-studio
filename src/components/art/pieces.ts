/**
 * プレイヤー駒の見た目(playerID '0'〜'3' に対応)。色・形・番号の3つで見分けられるようにする:
 * 色だけに頼らないよう、車両の形(屋根まわりの輪郭)もプレイヤーごとに変える。
 * すべて独自に描いた架空の車両で、特定の実在車両・事業者を表すものではない。
 */
export type PieceModel = 'express' | 'commuter' | 'tram' | 'steam';

export interface PieceStyle {
  /** 車体色。明るい盤面と濃い操作パネルの両方で見分けられる彩度にしている */
  color: string;
  model: PieceModel;
  /** 車両の呼び名(ツールチップ・読み上げ・凡例) */
  modelLabel: string;
}

export const PIECE_STYLES: readonly PieceStyle[] = [
  { color: '#e5484d', model: 'express', modelLabel: '流線形の特急' },
  { color: '#3e7bfa', model: 'commuter', modelLabel: '箱形の通勤電車' },
  { color: '#2a9d68', model: 'tram', modelLabel: 'パンタグラフの路面電車' },
  { color: '#f0a81c', model: 'steam', modelLabel: '煙突の機関車' },
];

export function pieceStyle(playerId: string): PieceStyle {
  const index = Number(playerId);
  const safe = Number.isInteger(index) && index >= 0 ? index : 0;
  return PIECE_STYLES[safe % PIECE_STYLES.length];
}

/** 駒の正面に掲げる番号(playerID '0' → 1) */
export function pieceNumber(playerId: string): number {
  const index = Number(playerId);
  return Number.isInteger(index) && index >= 0 ? index + 1 : 1;
}

/**
 * 駒の描画範囲(足元の中央が原点、白い縁取りを含む)。
 * 盤面での並べ方(map/pieces.ts)とアイコンの viewBox に使う。
 */
export const PIECE_BOUNDS = { x: -15, y: -36.5, width: 30, height: 38 };
