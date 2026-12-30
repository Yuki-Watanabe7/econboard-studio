import type { ItemDefinition } from '../../game/types';
import { ArtTile } from './ArtTile';
import { itemArt, type ItemArt } from './items';

/** サイコロの目の位置(1辺を 0〜1 とした割合) */
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.28, 0.28],
    [0.5, 0.5],
    [0.72, 0.72],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.28, 0.25],
    [0.72, 0.25],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.75],
    [0.72, 0.75],
  ],
};

function Die({
  x,
  y,
  size,
  value,
  rotate = 0,
}: {
  x: number;
  y: number;
  size: number;
  value: number;
  rotate?: number;
}) {
  const c = size / 2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${c} ${c})`}>
      <rect width={size} height={size} rx={size * 0.24} />
      {PIPS[value].map(([px, py]) => (
        <circle
          key={`${px}-${py}`}
          cx={px * size}
          cy={py * size}
          r={size * 0.095}
          fill="currentColor"
          stroke="none"
        />
      ))}
    </g>
  );
}

function glyphFor(art: ItemArt) {
  switch (art.kind) {
    case 'cash':
      return (
        <>
          <path d="M11.6 19.5H5V2.5h8.5l4 4v5" />
          <path d="M13.5 2.5v4h4" />
          <path d="M8 8.5h4M8 11.5h5M8 14.5h2.6" />
          <circle cx="16.5" cy="17" r="5" />
          <path d="M18.15 15.35a2.12 2.12 0 1 0 0 3.29V17h-1.5" />
        </>
      );
    case 'dice':
      return art.diceCount >= 3 ? (
        <>
          <Die x={7.5} y={2.2} size={9} value={6} />
          <Die x={2.2} y={12.6} size={9} value={4} rotate={-7} />
          <Die x={12.8} y={12.6} size={9} value={2} rotate={7} />
        </>
      ) : (
        <>
          <Die x={2.2} y={7.2} size={9.4} value={5} rotate={-10} />
          <Die x={12.4} y={7.6} size={9.4} value={3} rotate={9} />
        </>
      );
    case 'ticket':
      return (
        <>
          <path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Z" />
          <path d="M8 12h6m3-4v1m0 3v1m0 3v1" />
        </>
      );
    case 'coupon':
      return (
        <>
          <path d="M3 3h10l9 9-10 10-9-9Z" />
          <circle cx="6.5" cy="6.5" r="1" />
          <path d="M10 16l5-7" />
          <circle cx="10" cy="10" r="1" />
          <circle cx="15" cy="15" r="1" />
        </>
      );
    case 'reroll':
      return (
        <>
          <Die x={7.4} y={7.4} size={9.2} value={3} />
          <path d="M20.9 8.8A9.5 9.5 0 0 0 3.1 8.8M3.1 15.2a9.5 9.5 0 0 0 17.8 0" />
          <path d="M1.4 5.9 3.1 8.8 6.2 7.5M22.6 18.1l-1.7-2.9-3.1 1.3" />
        </>
      );
    default:
      return (
        <>
          <path d="M4.5 11h15v10h-15zM3 7.5h18V11H3zM12 7.5V21" />
          <path d="M12 7.5C10.5 4 6 3.5 6.8 6.3c.4 1.2 2.8 1.2 5.2 1.2zm0 0c1.5-3.5 6-4 5.2-1.2-.4 1.2-2.8 1.2-5.2 1.2z" />
        </>
      );
  }
}

/** SVG の中に置くアイテムのグリフ(24×24 の座標、色は親の color を継ぐ) */
export function ItemGlyph({
  definition,
  strokeWidth = 1.8,
}: {
  definition: Pick<ItemDefinition, 'effect'>;
  strokeWidth?: number;
}) {
  const art = itemArt(definition);
  return (
    <g
      className={`item-glyph item-glyph--${art.kind}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {glyphFor(art)}
    </g>
  );
}

/** 文中・チップに置く小さなアイテム記号(色は文字色を継ぐ) */
export function ItemIcon({
  definition,
  size = 16,
  className,
  label,
}: {
  definition: Pick<ItemDefinition, 'effect'>;
  size?: number;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      className={className ? `item-icon ${className}` : 'item-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <ItemGlyph definition={definition} />
    </svg>
  );
}

/** アイテムのカード絵札(所持アイテム・ショップ) */
export function ItemTile({
  definition,
  size = 44,
  className,
}: {
  definition: Pick<ItemDefinition, 'effect' | 'name'>;
  size?: number;
  className?: string;
}) {
  const art = itemArt(definition);
  return (
    <ArtTile
      color={art.color}
      size={size}
      variant="card"
      className={className}
      label={`${definition.name}(${art.motif})`}
    >
      <ItemGlyph definition={definition} strokeWidth={1.6} />
    </ArtTile>
  );
}
