/**
 * 手番の演出(サイコロ・手番の切り替え)の長さと、サイコロの向きの計算(移動の演出は turn/travel.ts)。
 *
 * どれも表示だけのための純粋関数で、出目は常にゲーム層が決めた値(GameState.lastDiceRolls)を使う。
 * 転がる途中の向きは出目と何個目かから決まった計算で求め、乱数は一切使わない
 * (ゲームの乱数を消費せず、同じ出目なら同じ動きになる)。
 */

/** 演出の量。full=標準、short=短め、off=なし(出目をすぐに表示し、駒もすぐ到着させる) */
export type MotionLevel = 'full' | 'short' | 'off';

export const MOTION_LEVELS: { id: MotionLevel; label: string; description: string }[] = [
  {
    id: 'full',
    label: '標準',
    description: 'サイコロが転がり、駒が駅を順に進み、手番の切り替えを大きく知らせる',
  },
  { id: 'short', label: '短め', description: 'サイコロと移動の演出の時間を半分ほどにする' },
  { id: 'off', label: 'なし', description: '出目をすぐに表示し、駒もすぐ到着させる' },
];

/** 保存してある演出の設定を読む。未設定なら OS の「視差効果を減らす」に合わせる */
export function resolveMotionLevel(
  stored: string | null,
  prefersReducedMotion: boolean,
): MotionLevel {
  if (stored === 'full' || stored === 'short' || stored === 'off') return stored;
  return prefersReducedMotion ? 'off' : 'full';
}

/** サイコロ1個が転がって止まるまで(ミリ秒) */
const ROLL_MS: Record<MotionLevel, number> = { full: 900, short: 420, off: 0 };
/** 2個目以降のサイコロが止まるまでの遅れ(1個ごと、ミリ秒) */
const STAGGER_MS: Record<MotionLevel, number> = { full: 140, short: 60, off: 0 };
/** 手番が替わったことを知らせる帯を出しておく時間(ミリ秒)。0 なら出さない */
const BANNER_MS: Record<MotionLevel, number> = { full: 1500, short: 800, off: 0 };

export interface RollTiming {
  /** サイコロ1個が転がる時間 */
  rollMs: number;
  /** i 個目のサイコロの開始の遅れ = i × staggerMs */
  staggerMs: number;
  /** すべてのサイコロが止まり、出目が確定するまで */
  totalMs: number;
}

export function rollTiming(level: MotionLevel, diceCount: number): RollTiming {
  const rollMs = ROLL_MS[level];
  const staggerMs = STAGGER_MS[level];
  const totalMs = rollMs === 0 ? 0 : rollMs + staggerMs * Math.max(0, diceCount - 1);
  return { rollMs, staggerMs, totalMs };
}

export function turnBannerMs(level: MotionLevel): number {
  return BANNER_MS[level];
}

/**
 * 段階が替わった直後に主な操作を受け付けない時間(ミリ秒)。演出の設定にかかわらず置く。
 * 「移動する」「ターン終了」の連打で、次の段階の操作(ターン終了・次の人のサイコロ)まで押してしまうのを防ぐ。
 */
export const INPUT_LOCK_MS = 450;

/** 立方体の向き。外側の傾き(tilt)を掛けたうえで、出目の面を正面に向ける回転(x, y, z)を表す */
export interface DiePose {
  x: number;
  y: number;
  z: number;
}

/**
 * 各面を立方体のどこに貼るか(面を中心から手前へ押し出す前の回転、度)。
 * 1=正面、6=背面、3=右、4=左、5=上、2=下(向かい合う面の和が7)。Die.tsx がこの回転で面を置く。
 */
export const FACE_PLACEMENTS: Record<number, DiePose> = {
  1: { x: 0, y: 0, z: 0 },
  2: { x: -90, y: 0, z: 0 },
  3: { x: 0, y: 90, z: 0 },
  4: { x: 0, y: -90, z: 0 },
  5: { x: 90, y: 0, z: 0 },
  6: { x: 0, y: 180, z: 0 },
};

/** 出目の面を正面に向ける立方体の回転(度)。FACE_PLACEMENTS の逆向き */
const FACE_POSES: Record<number, DiePose> = {
  1: { x: 0, y: 0, z: 0 },
  2: { x: 90, y: 0, z: 0 },
  3: { x: 0, y: -90, z: 0 },
  4: { x: 0, y: 90, z: 0 },
  5: { x: -90, y: 0, z: 0 },
  6: { x: 0, y: 180, z: 0 },
};

/** 静止したサイコロの向き(出目の面が正面) */
export function dieRestPose(value: number): DiePose {
  return FACE_POSES[value] ?? FACE_POSES[1];
}

/**
 * 転がり始めの向き。止まる向きから数回転ずらした向きで、そこから止まる向きまで回して転がって見せる。
 * 360° の倍数からさらに少しずらし、始めの一瞬に出目の面が正面に見えないようにする。
 * 何個目かで回り方を変え、複数のサイコロが同じ動きにならないようにする。
 */
export function dieSpinPose(value: number, index: number): DiePose {
  const rest = dieRestPose(value);
  const variant = index % 3;
  return {
    x: rest.x - 630 - 90 * variant,
    y: rest.y + 450 + 180 * variant,
    z: rest.z + (variant === 1 ? -180 : 180),
  };
}

/** CSS の transform に使う形にする。どの向きも同じ関数の並びにして、回転の間を補間できるようにする */
export function poseTransform(pose: DiePose): string {
  return `rotateX(${pose.x}deg) rotateY(${pose.y}deg) rotateZ(${pose.z}deg)`;
}

/** 出目の読み上げ・表示用の式(例: [3, 5] → 「3 + 5 = 8」、[4] → 「4」) */
export function formatDiceResult(rolls: number[]): string {
  if (rolls.length <= 1) return rolls.length === 1 ? String(rolls[0]) : '';
  const total = rolls.reduce((sum, r) => sum + r, 0);
  return `${rolls.join(' + ')} = ${total}`;
}

/** 1〜6 の目の位置(3×3 の格子の列, 行) */
export const PIP_LAYOUT: Record<number, [number, number][]> = {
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
