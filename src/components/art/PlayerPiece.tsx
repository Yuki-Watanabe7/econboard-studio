import type { ReactNode } from 'react';
import { PIECE_BOUNDS, pieceNumber, pieceStyle, type PieceModel } from './pieces';

/** 窓・番号などの濃い色(盤面の文字色と同じ藍) */
const INK = '#1f2a44';
const GLASS = '#26355a';
const LAMP = '#fff4c2';
const SHADE = 'rgba(10, 16, 34, 0.38)';
/** 破産したプレイヤーの駒の車体色 */
const RETIRED = '#8d94a8';

interface ModelParts {
  /** 車体の輪郭(白い縁取りと塗りの両方に使う) */
  silhouette: string[];
  /** 縁取りを付ける線(パンタグラフなど) */
  wires?: string;
  /** 車体の上に重ねる部品(窓・影など)。color は車体色 */
  details: (color: string) => ReactNode;
  /** 番号を掲げる円板(ヘッドマーク) */
  plate: { cx: number; cy: number; r: number; fontSize: number };
  lamps: { cx: number; cy: number; r: number }[];
}

const SKIRT_WIDE = 'M-13 -4H13V-2.5Q13 0 10.5 0H-10.5Q-13 0 -13 -2.5Z';

/**
 * 原点を駒の足元(下辺の中央)に置き、上へ伸びる正面形の車両。幅は約26、高さは約31〜35。
 * 屋根まわりの輪郭(丸い屋根・平らな屋根と行先表示・パンタグラフ・煙突)で4種類を見分ける。
 */
const MODELS: Record<PieceModel, ModelParts> = {
  express: {
    silhouette: [
      'M-13 -2.5V-17C-13 -26 -7.5 -31 0 -31C7.5 -31 13 -26 13 -17V-2.5Q13 0 10.5 0H-10.5Q-13 0 -13 -2.5Z',
    ],
    details: () => (
      <>
        <path
          d="M-9.5 -17.5C-9.5 -23.5 -5.5 -27.5 0 -27.5C5.5 -27.5 9.5 -23.5 9.5 -17.5Z"
          fill={GLASS}
        />
        <path d="M-6.6 -18.6L-3.6 -24.6" className="piece-glint" />
        <path d={SKIRT_WIDE} fill={SHADE} />
      </>
    ),
    plate: { cx: 0, cy: -10, r: 6.3, fontSize: 9.5 },
    lamps: [
      { cx: -9.6, cy: -9.6, r: 1.8 },
      { cx: 9.6, cy: -9.6, r: 1.8 },
    ],
  },
  commuter: {
    silhouette: [
      'M-13 -2.5V-27.5Q-13 -30 -10.5 -30H10.5Q13 -30 13 -27.5V-2.5Q13 0 10.5 0H-10.5Q-13 0 -13 -2.5Z',
    ],
    details: (color) => (
      <>
        <rect x={-7} y={-28.9} width={14} height={3.3} rx={1} fill={LAMP} />
        <rect x={-10} y={-24.4} width={20} height={7.6} rx={1.5} fill={GLASS} />
        <path d="M0 -24.4V-16.8" stroke={color} strokeWidth={1.8} />
        <path d="M-7.6 -18L-5.6 -23.4" className="piece-glint" />
        <path d={SKIRT_WIDE} fill={SHADE} />
      </>
    ),
    plate: { cx: 0, cy: -10, r: 6.3, fontSize: 9.5 },
    lamps: [
      { cx: -9.6, cy: -9.6, r: 1.8 },
      { cx: 9.6, cy: -9.6, r: 1.8 },
    ],
  },
  tram: {
    silhouette: [
      'M-12 -2.5V-25Q-12 -28 -9 -28H9Q12 -28 12 -25V-2.5Q12 0 9.5 0H-9.5Q-12 0 -12 -2.5Z',
    ],
    wires: 'M-5 -28.2L0 -33.2L5 -28.2M-7 -34.4H7M0 -33.2V-34.4',
    details: () => (
      <>
        <rect x={-9} y={-25} width={18} height={9} rx={2} fill={GLASS} />
        <path d="M-6 -17.4L-3.8 -23.4" className="piece-glint" />
        <path d="M-12 -4H12V-2.5Q12 0 9.5 0H-9.5Q-12 0 -12 -2.5Z" fill={SHADE} />
      </>
    ),
    plate: { cx: 0, cy: -9.6, r: 6, fontSize: 9 },
    lamps: [
      { cx: -8.9, cy: -9.6, r: 1.6 },
      { cx: 8.9, cy: -9.6, r: 1.6 },
    ],
  },
  steam: {
    silhouette: [
      'M-3.6 -25.5V-30.5H-5.2V-34H5.2V-30.5H3.6V-25.5Z',
      'M-12.5 -15A12.5 12.5 0 1 0 12.5 -15A12.5 12.5 0 1 0 -12.5 -15Z',
      'M-13 -5.5H13V-1.5Q13 0 11.5 0H-11.5Q-13 0 -13 -1.5Z',
    ],
    details: () => (
      <>
        <path d="M-3.6 -25.5V-30.5H-5.2V-34H5.2V-30.5H3.6V-25.5Z" fill={SHADE} />
        <circle cy={-15} r={10.4} fill="none" stroke={SHADE} strokeWidth={1.3} />
        <path d="M-13 -5.5H13V-1.5Q13 0 11.5 0H-11.5Q-13 0 -13 -1.5Z" fill={SHADE} />
      </>
    ),
    plate: { cx: 0, cy: -15, r: 7, fontSize: 10.5 },
    lamps: [
      { cx: -9, cy: -2.7, r: 1.5 },
      { cx: 9, cy: -2.7, r: 1.5 },
    ],
  },
};

interface PlayerPieceProps {
  playerId: string;
  /** 破産して盤面から外れたプレイヤー(灰色の車体に×印) */
  retired?: boolean;
  /** 金色の縁取りで目立たせる(盤面の手番の駒) */
  highlighted?: boolean;
}

/**
 * プレイヤーの駒(SVG の <g> の中身)。盤面・プレイヤー表示・所有者表示などで同じ形を使う。
 * 位置や大きさは呼び出し側の transform で決める(移動アニメーションからも同じ部品を使える)。
 */
export function PlayerPiece({ playerId, retired = false, highlighted = false }: PlayerPieceProps) {
  const style = pieceStyle(playerId);
  const parts = MODELS[style.model];
  const color = retired ? RETIRED : style.color;
  const { plate } = parts;
  return (
    <g
      className={
        retired ? `piece piece--${style.model} piece--retired` : `piece piece--${style.model}`
      }
    >
      {highlighted && (
        <g className="piece-halo">
          {parts.silhouette.map((d) => (
            <path key={d} d={d} />
          ))}
          {parts.wires && <path d={parts.wires} className="piece-halo-wire" />}
        </g>
      )}
      <g className="piece-outline">
        {parts.silhouette.map((d) => (
          <path key={d} d={d} />
        ))}
        {parts.wires && <path d={parts.wires} className="piece-outline-wire" />}
      </g>
      {parts.wires && <path d={parts.wires} className="piece-wire" stroke={INK} />}
      {parts.silhouette.map((d) => (
        <path key={d} d={d} fill={color} />
      ))}
      {parts.details(color)}
      {parts.lamps.map((lamp) => (
        <circle key={lamp.cx} {...lamp} fill={retired ? '#c9ccd6' : LAMP} className="piece-lamp" />
      ))}
      <circle cx={plate.cx} cy={plate.cy} r={plate.r} className="piece-plate" />
      <text
        x={plate.cx}
        y={plate.cy + plate.fontSize * 0.36}
        textAnchor="middle"
        className="piece-number"
        style={{ fontSize: plate.fontSize }}
        fill={retired ? RETIRED : INK}
      >
        {pieceNumber(playerId)}
      </text>
      {retired && (
        <g className="piece-retired-mark" transform="translate(10 -28)">
          <circle r={5.2} />
          <path d="M-2.3 -2.3L2.3 2.3M2.3 -2.3L-2.3 2.3" />
        </g>
      )}
    </g>
  );
}

interface PlayerPieceIconProps extends PlayerPieceProps {
  /** 高さ(px)。幅は形に合わせて決まる */
  size?: number;
  className?: string;
  /** 指定すると読み上げ対象になる(省略時は装飾として隠す) */
  label?: string;
}

/** HTML の中に置く駒(プレイヤー一覧・手番表示・所有者表示など) */
export function PlayerPieceIcon({
  playerId,
  retired,
  size = 24,
  className,
  label,
}: PlayerPieceIconProps) {
  const { x, y, width, height } = PIECE_BOUNDS;
  return (
    <svg
      className={className ? `piece-icon ${className}` : 'piece-icon'}
      width={(size * width) / height}
      height={size}
      viewBox={`${x} ${y} ${width} ${height}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <PlayerPiece playerId={playerId} retired={retired} />
    </svg>
  );
}

/** 駒と名前を並べたプレイヤー表示(物件の所有者・トレードの相手など)。文字はプレイヤー色 */
export function PlayerTag({
  playerId,
  name,
  suffix,
  retired,
}: {
  playerId: string;
  name: string;
  /** 名前の後ろに続ける文字(例: 「 所有」「(自分)」) */
  suffix?: string;
  retired?: boolean;
}) {
  return (
    <span
      className="player-tag"
      style={{ color: retired ? undefined : pieceStyle(playerId).color }}
    >
      <PlayerPieceIcon playerId={playerId} retired={retired} size={18} />
      {name}
      {suffix}
    </span>
  );
}
