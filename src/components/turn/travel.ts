import type { GameState, PlayerId, StationId } from '../../game/types';
import type { Point } from '../scenery/geometry';
import type { MotionLevel } from './motion';

/**
 * 移動の演出(駒が経路に沿って駅から駅へ進む)の長さ・進み具合・位置と、演出を始めるきっかけの判定。
 *
 * 演出は確定したゲームの状態を見せるための表示だけの状態で、moveTo が受け付けられて到着が決まった後に始める
 * (途中の駅で到着の効果は起きず、moveTo を重ねて送ることもない)。どれも純粋関数で、乱数は使わない。
 */

/** 移動の1回分(ゲームの状態の変化から読み取ったもの) */
export interface TravelMove {
  playerId: PlayerId;
  fromStationId: StationId;
  toStationId: StationId;
  /** 進んだ歩数(= 出目の合計) */
  steps: number;
}

/**
 * 直前の状態と今の状態を比べ、手番のプレイヤーが行き先を選んで移動したところなら、その移動を返す。
 * 「行き先を選んでいる(awaitingDestination)」から同じ手番・同じ出目のまま「到着(arrived)」になり、
 * 着いた駅が移動候補にあった場合だけを移動とみなす。ほかの変化(手番の交代・振り直し・別の操作)では null。
 */
export function detectTravel(before: GameState, after: GameState): TravelMove | null {
  if (before.turnStage !== 'awaitingDestination' || after.turnStage !== 'arrived') return null;
  if (
    before.currentPlayerId !== after.currentPlayerId ||
    before.turnNumber !== after.turnNumber ||
    before.diceRollCount !== after.diceRollCount
  ) {
    return null;
  }
  const steps = before.lastDiceRoll ?? 0;
  if (steps <= 0) return null;
  const was = before.players.find((p) => p.id === before.currentPlayerId);
  const now = after.players.find((p) => p.id === after.currentPlayerId);
  if (!was || !now || !before.reachableStationIds.includes(now.currentStationId)) return null;
  return {
    playerId: now.id,
    fromStationId: was.currentStationId,
    toStationId: now.currentStationId,
    steps,
  };
}

/** 移動の演出を見分ける目印(1回の出目につき移動は1回なので、手番と振った回数で決まる) */
export function travelKey(state: Pick<GameState, 'turnNumber' | 'diceRollCount'>): string {
  return `${state.turnNumber}:${state.diceRollCount}`;
}

export interface TravelTiming {
  /** 1駅進むのにかける時間 */
  stepMs: number;
  /** 出発から到着駅に着くまで(stepMs × 歩数) */
  moveMs: number;
  /** 到着駅に着いてから、到着後の操作を受け付けるまでの短い間 */
  settleMs: number;
  totalMs: number;
}

/** 1駅あたりの標準の時間(ミリ秒) */
const STEP_MS: Record<MotionLevel, number> = { full: 420, short: 210, off: 0 };
/** 長い移動で1駅あたりを縮めるときの下限 */
const MIN_STEP_MS: Record<MotionLevel, number> = { full: 190, short: 100, off: 0 };
/** 移動にかける時間の上限の目安。歩数が多いときは1駅あたりを縮めて、この長さに収める */
const MAX_MOVE_MS: Record<MotionLevel, number> = { full: 4200, short: 2000, off: 0 };
const SETTLE_MS: Record<MotionLevel, number> = { full: 260, short: 120, off: 0 };

/**
 * 移動の演出の長さ。短い移動は1駅ずつ見せ、長い移動は1駅あたりを縮めてテンポを保つ
 * (標準で18歩でも5秒以内)。演出なし(off)は 0 で、駒はすぐ到着駅に表示する。
 */
export function travelTiming(level: MotionLevel, steps: number): TravelTiming {
  const base = STEP_MS[level];
  if (base === 0 || steps <= 0) return { stepMs: 0, moveMs: 0, settleMs: 0, totalMs: 0 };
  const stepMs = Math.round(
    Math.min(base, Math.max(MIN_STEP_MS[level], MAX_MOVE_MS[level] / steps)),
  );
  const moveMs = stepMs * steps;
  const settleMs = SETTLE_MS[level];
  return { stepMs, moveMs, settleMs, totalMs: moveMs + settleMs };
}

/** 駅に近づくと少し速度を落とす強さ(0 で等速)。各駅に止まりながら進むように見せ、歩数を数えやすくする */
const STATION_EASE = 0.45;

/**
 * 出発からの経過時間に対する進み具合(0 〜 歩数)。整数 k のとき、ちょうど経路の k 番目の駅にいる。
 * 時間とともに必ず増え、moveMs 以降は歩数(到着駅)で止まる。
 */
export function travelProgress(elapsedMs: number, timing: TravelTiming, steps: number): number {
  if (steps <= 0 || timing.moveMs <= 0 || timing.stepMs <= 0) return Math.max(0, steps);
  const t = Math.min(Math.max(elapsedMs, 0), timing.moveMs) / timing.stepMs;
  const k = Math.min(Math.floor(t), steps - 1);
  const u = Math.min(1, t - k);
  const smooth = u * u * (3 - 2 * u);
  return k + u + STATION_EASE * (smooth - u);
}

/** 進み具合のうち、通り過ぎた(着いた)駅の数 */
export function completedSteps(progress: number, steps: number): number {
  return Math.max(0, Math.min(steps, Math.floor(progress + 1e-6)));
}

export interface PathPosition {
  point: Point;
  /** 進んでいる向き(長さ1。経路が1駅だけなら 0) */
  heading: Point;
  /** 今いる区間(points[segment] → points[segment + 1]) */
  segment: number;
}

/** 駅の位置の並び(経路)の上で、進み具合 progress の位置と向き */
export function pointOnPath(points: Point[], progress: number): PathPosition {
  if (points.length === 0) return { point: { x: 0, y: 0 }, heading: { x: 0, y: 0 }, segment: 0 };
  if (points.length === 1) return { point: points[0], heading: { x: 0, y: 0 }, segment: 0 };
  const steps = points.length - 1;
  const p = Math.min(Math.max(progress, 0), steps);
  const segment = Math.min(Math.floor(p), steps - 1);
  const u = p - segment;
  const a = points[segment];
  const b = points[segment + 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  return {
    point: { x: a.x + dx * u, y: a.y + dy * u },
    heading: length > 0 ? { x: dx / length, y: dy / length } : { x: 0, y: 0 },
    segment,
  };
}

/** 経路を、進み具合 progress の位置で通ってきた部分とこれから進む部分に分ける(どちらもその位置を含む) */
export function splitPath(points: Point[], progress: number): { passed: Point[]; ahead: Point[] } {
  if (points.length < 2) return { passed: [...points], ahead: [...points] };
  const { point, segment } = pointOnPath(points, progress);
  return {
    passed: [...points.slice(0, segment + 1), point],
    ahead: [point, ...points.slice(segment + 1)],
  };
}
