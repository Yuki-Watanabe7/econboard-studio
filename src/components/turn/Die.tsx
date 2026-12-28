import type { CSSProperties } from 'react';
import {
  FACE_PLACEMENTS,
  PIP_LAYOUT,
  dieRestPose,
  dieSpinPose,
  poseTransform,
  type RollTiming,
} from './motion';

const FACES = [1, 2, 3, 4, 5, 6] as const;

/** 面を立方体の表面に置く変形(配置の回転のあと、一辺の半分だけ手前へ押し出す) */
function faceTransform(face: number): string {
  return `${poseTransform(FACE_PLACEMENTS[face])} translateZ(calc(var(--die-edge) / 2))`;
}

interface DieProps {
  /** 出目(ゲーム層が決めた値。1〜6) */
  value: number;
  /** 何個目のサイコロか。転がり方と止まる順をずらす */
  index?: number;
  /** 一辺の長さ(px) */
  size?: number;
  /** 転がっている最中か。false なら出目の面だけを平らに描く */
  rolling?: boolean;
  timing?: RollTiming;
}

/**
 * サイコロ1個。転がっている間は立体(CSS の 3D 変形で組んだ6面の立方体)で、止まったら
 * 出目の面だけを正面から見た平らな目で描く。立体のまま止めると上の面が出目に見えることがあるため、
 * 転がる最後に傾きを戻して出目の面を真正面に向け、平らな目と同じ見え方で止める。
 * 向きの計算に乱数は使わない(motion.ts)。
 */
export function Die({ value, index = 0, size = 44, rolling = false, timing }: DieProps) {
  if (!rolling) return <DieFace value={value} size={size} />;
  const style = {
    '--die-size': `${size}px`,
    '--die-rest': poseTransform(dieRestPose(value)),
    '--die-spin': poseTransform(dieSpinPose(value, index)),
    '--die-roll-ms': `${timing?.rollMs ?? 0}ms`,
    '--die-delay': `${index * (timing?.staggerMs ?? 0)}ms`,
  } as CSSProperties;
  return (
    <span className="die die--rolling" style={style} role="img" aria-label="転がっているサイコロ">
      <span className="die-shadow" aria-hidden="true" />
      <span className="die-hop" aria-hidden="true">
        <span className="die-cube">
          {/* 角を丸めた面の隙間から向こうが透けないよう、中心に断面を3枚置く */}
          <span className="die-core die-core--z" />
          <span className="die-core die-core--x" />
          <span className="die-core die-core--y" />
          {FACES.map((face) => (
            <span
              key={face}
              className={`die-face die-face--${face}`}
              style={{ transform: faceTransform(face) }}
            >
              {PIP_LAYOUT[face].map(([col, row]) => (
                <span
                  key={`${col}-${row}`}
                  className={face === 1 ? 'die-pip die-pip--one' : 'die-pip'}
                  style={{ gridColumn: col + 1, gridRow: row + 1 }}
                />
              ))}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/** 止まったサイコロの目(出目の面を正面から見た平らな絵) */
export function DieFace({ value, size = 44 }: { value: number; size?: number }) {
  const pips = PIP_LAYOUT[value] ?? [];
  return (
    <svg
      className="dice-face"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={`出目 ${value}`}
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

/** まだ振っていないときの空の枠 */
export function DieSlot({ size = 44 }: { size?: number }) {
  return (
    <span
      className="die-slot"
      style={{ '--die-size': `${size}px` } as CSSProperties}
      role="img"
      aria-label="まだ振っていない"
    />
  );
}
