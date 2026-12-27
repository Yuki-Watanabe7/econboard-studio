import type { ReactNode } from 'react';

interface ArtTileProps {
  /** 地色 */
  color: string;
  /** 一辺の大きさ(px) */
  size?: number;
  /**
   * scene: 街並みの影と地面を敷いた絵札(物件)
   * card: 内側に縁取りのあるカード(アイテム)
   */
  variant: 'scene' | 'card';
  className?: string;
  label?: string;
  /** 24×24 の線画グリフ。白で中央に大きく描く */
  children: ReactNode;
}

/** 遠景の街並み(物件の絵札の背景)。どのカテゴリでも同じ影を使い、主役のグリフを引き立てる */
const SKYLINE = 'M0 34V27h4v-5h5v7h3V19h6v9h4v-6h4v-8h5v10h3v-4h5v7h4v-3h5v16H0z';

/**
 * パネルに置く 48×48 の絵札。物件カテゴリとアイテムで同じ枠を使い、
 * 盤面の小さな記号と同じグリフを大きく描くことで、縮小しても同じものだと分かるようにする。
 */
export function ArtTile({ color, size = 44, variant, className, label, children }: ArtTileProps) {
  return (
    <svg
      className={`art-tile art-tile--${variant}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <rect width={48} height={48} rx={11} fill={color} />
      <path d="M11 0h26a11 11 0 0 1 11 11v8H0v-8A11 11 0 0 1 11 0z" fill="#ffffff" opacity={0.14} />
      {variant === 'scene' ? (
        <>
          <path d={SKYLINE} transform="translate(0 2)" fill="#ffffff" opacity={0.13} />
          <path d="M0 37H48A11 11 0 0 1 37 48H11A11 11 0 0 1 0 37Z" fill="#0a1022" opacity={0.2} />
        </>
      ) : (
        <rect
          x={3.5}
          y={3.5}
          width={41}
          height={41}
          rx={8}
          fill="none"
          stroke="#ffffff"
          strokeOpacity={0.45}
          strokeWidth={1.4}
        />
      )}
      <g color="#ffffff" transform="translate(9 7.5) scale(1.25)">
        {children}
      </g>
    </svg>
  );
}
