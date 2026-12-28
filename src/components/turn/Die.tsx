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
  return `${poseTransform(FACE_PLACEMENTS[face])} translateZ(calc(var(--die-size) / 2))`;
}

interface DieProps {
  /** 出目(ゲーム層が決めた値。1〜6) */
  value: number;
  /** 何個目のサイコロか。転がり方と止まる順をずらす */
  index?: number;
  /** 一辺の長さ(px) */
  size?: number;
  /** 転がっている最中か。false なら出目の面を正面に向けて静止させる */
  rolling?: boolean;
  timing?: RollTiming;
}

/**
 * 立体のサイコロ1個(CSS の 3D 変形で6面の立方体を組み、少し傾けて上面と側面も見せる)。
 * 転がる動きは「止まる向きから数回転ずらした向き → 止まる向き」の回転で表し、
 * 最後は必ず出目の面が正面に来る。向きの計算に乱数は使わない(motion.ts)。
 */
export function Die({ value, index = 0, size = 44, rolling = false, timing }: DieProps) {
  const style = {
    '--die-size': `${size}px`,
    '--die-rest': poseTransform(dieRestPose(value)),
    '--die-spin': poseTransform(dieSpinPose(value, index)),
    '--die-roll-ms': `${timing?.rollMs ?? 0}ms`,
    '--die-delay': `${index * (timing?.staggerMs ?? 0)}ms`,
  } as CSSProperties;
  return (
    <span
      className={`die ${rolling ? 'die--rolling' : ''}`}
      style={style}
      role="img"
      aria-label={rolling ? '転がっているサイコロ' : `出目 ${value}`}
    >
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
