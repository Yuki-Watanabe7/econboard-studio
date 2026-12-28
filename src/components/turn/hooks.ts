import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveMotionLevel, type MotionLevel } from './motion';

/**
 * 手番の演出と操作の受け付けを扱うフック。どれも画面の表示だけを変え、ゲームの状態には触れない。
 */

const MOTION_STORAGE_KEY = 'econboard:motion';

function readStoredMotion(): string | null {
  try {
    return window.localStorage.getItem(MOTION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 演出の設定(標準/短め/なし)。選んだ値はブラウザに保存し、次のゲームでも使う。
 * 未設定なら OS の「視差効果を減らす」に合わせる。
 */
export function useMotionLevel(): [MotionLevel, (level: MotionLevel) => void] {
  const [level, setLevel] = useState<MotionLevel>(() =>
    typeof window === 'undefined'
      ? 'full'
      : resolveMotionLevel(readStoredMotion(), prefersReducedMotion()),
  );
  const change = useCallback((next: MotionLevel) => {
    setLevel(next);
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, next);
    } catch {
      // 保存できなくても、このゲームの間は選んだ設定で動く
    }
  }, []);
  return [level, change];
}

/**
 * サイコロの演出の状態。rollCount(GameState.diceRollCount)が増えたら totalMs の間「転がっている」にする。
 * 画面を開いた時点で振り終えていた出目は転がさずに見せる。skip で演出をすぐに終えられる。
 */
export function useDiceRoll(
  rollCount: number,
  totalMs: number,
): { rolling: boolean; skip: () => void } {
  const [seenCount, setSeenCount] = useState(rollCount);
  const [rollingCount, setRollingCount] = useState<number | null>(null);
  if (seenCount !== rollCount) {
    setSeenCount(rollCount);
    setRollingCount(totalMs > 0 ? rollCount : null);
  }
  useEffect(() => {
    if (rollingCount === null) return;
    const timer = window.setTimeout(() => setRollingCount(null), totalMs);
    return () => window.clearTimeout(timer);
  }, [rollingCount, totalMs]);
  const skip = useCallback(() => setRollingCount(null), []);
  return { rolling: rollingCount !== null, skip };
}

/**
 * 手番が替わったことを知らせる帯の表示。turnKey が変わるたび(ゲーム開始時を含む)に durationMs の間だけ出す。
 * turnKey が null(ゲーム終了後)や durationMs が 0(演出なし)なら出さない。
 */
export function useTurnBanner(
  turnKey: string | null,
  durationMs: number,
): { visible: boolean; dismiss: () => void } {
  const [shownKey, setShownKey] = useState<string | null>(durationMs > 0 ? turnKey : null);
  const [prevKey, setPrevKey] = useState(turnKey);
  if (prevKey !== turnKey) {
    setPrevKey(turnKey);
    setShownKey(durationMs > 0 ? turnKey : null);
  }
  useEffect(() => {
    if (shownKey === null) return;
    const timer = window.setTimeout(() => setShownKey(null), durationMs);
    return () => window.clearTimeout(timer);
  }, [shownKey, durationMs]);
  const dismiss = useCallback(() => setShownKey(null), []);
  return { visible: shownKey !== null && shownKey === turnKey, dismiss };
}

/**
 * 主な操作の連打を防ぐ。stageKey(手番・段階・振った回数)が変わった直後と、操作を送った直後の
 * lockMs の間は locked になり、run に渡した操作を捨てる。
 * 「移動する」の連打で「ターン終了」まで押す、「ターン終了」の連打で次の人のサイコロまで振る、
 * といった意図しない手番送りを防ぐ。ゲーム層は同じ move の重複を受け付けないが、
 * 別の move に化ける連打は画面側で止める必要がある。
 */
export function useInputLock(
  stageKey: string,
  lockMs: number,
): { locked: boolean; run: (action: () => void) => void } {
  const [lockToken, setLockToken] = useState<number | null>(null);
  const [prevKey, setPrevKey] = useState(stageKey);
  const lockedRef = useRef(false);
  const nextToken = useRef(0);
  if (prevKey !== stageKey) {
    setPrevKey(stageKey);
    nextToken.current += 1;
    setLockToken(nextToken.current);
  }
  useEffect(() => {
    lockedRef.current = lockToken !== null;
    if (lockToken === null) return;
    const timer = window.setTimeout(() => {
      lockedRef.current = false;
      setLockToken(null);
    }, lockMs);
    return () => window.clearTimeout(timer);
  }, [lockToken, lockMs]);
  const run = useCallback((action: () => void) => {
    // 同じイベント処理の中で続けて呼ばれても1回目だけを通す(state の反映を待たない)
    if (lockedRef.current) return;
    lockedRef.current = true;
    nextToken.current += 1;
    setLockToken(nextToken.current);
    action();
  }, []);
  return { locked: lockToken !== null, run };
}
