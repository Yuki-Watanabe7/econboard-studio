/** 1〜6 の目の位置(3×3 の格子) */
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** サイコロ1個の目。value が null なら振る前の空のサイコロを描く */
export function DiceFace({ value, size = 40 }: { value: number | null; size?: number }) {
  const pips = value === null ? [] : (PIPS[value] ?? []);
  return (
    <svg
      className={`dice-face ${value === null ? 'dice-face--empty' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={value === null ? 'まだ振っていない' : `出目 ${value}`}
    >
      <rect x="2" y="2" width="36" height="36" rx="9" className="dice-body" />
      {pips.map(([col, row]) => (
        <circle
          key={`${col}-${row}`}
          cx={11 + col * 9}
          cy={11 + row * 9}
          r={value === 1 ? 4.6 : 3.4}
          className={value === 1 ? 'dice-pip dice-pip--one' : 'dice-pip'}
        />
      ))}
    </svg>
  );
}
