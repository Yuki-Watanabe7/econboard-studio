import { useCallback, useEffect, useState } from 'react';
import type { GameState } from '../../game/types';
import {
  advancePanels,
  dismissPanel,
  nextDue,
  pushPanel,
  resumePanels,
  revealPanels,
  type FeedPanel,
  type FeedTiming,
} from './feed';
import { buildResultRows, diffBalances, newLogs, type ResultContext } from './results';

export interface ResultFeed {
  panels: FeedPanel[];
  /** 帯の残りの行をすぐに見せる */
  reveal: (key: string) => void;
  dismiss: (key: string) => void;
  /** すべての帯を閉じる(結果のダイアログを開くときなど) */
  clear: () => void;
  /** 帯を指している・操作している間は閉じない(残りの行はすぐに見せる) */
  setPaused: (paused: boolean) => void;
}

function lastLogId(state: GameState): number {
  return state.logs.length > 0 ? state.logs[state.logs.length - 1].id : -1;
}

/**
 * 画面に見せている状態(shown)の変化から、操作の結果の帯を作って順に見せる。
 * shown は移動の演出の間は移動前の状態のままなので、到着の結果は駒が着いてから出る。
 * - 初回はゲーム開始直後の予兆だけを表示する
 * - 一度帯にしたログは二度と帯にしない(同じ結果を繰り返し見せない)
 * - 帯は操作を妨げない。閉じても、時間が来て消えても、ゲームの進行には影響しない
 */
export function useResultFeed(
  shown: GameState,
  context: ResultContext,
  timing: FeedTiming,
): ResultFeed {
  const [prev, setPrev] = useState(shown);
  const [seenLogId, setSeenLogId] = useState(() => lastLogId(shown));
  const [panels, setPanels] = useState<FeedPanel[]>(() => {
    const opening = shown.logs.at(-1);
    if (shown.turnNumber !== 1 || opening?.detail?.kind !== 'forecast') return [];
    const rows = buildResultRows(shown, [opening], context, []);
    return pushPanel([], { rows, changes: [], lastLogId: opening.id }, performance.now(), timing);
  });
  const [paused, setPausedState] = useState(false);

  let current = panels;
  if (prev !== shown) {
    setPrev(shown);
    const fresh = newLogs(prev, shown).filter((log) => log.id > seenLogId);
    if (fresh.length > 0) {
      const last = fresh[fresh.length - 1].id;
      setSeenLogId(last);
      const changes = diffBalances(prev, shown);
      const rows = buildResultRows(shown, fresh, context, changes);
      if (rows.length > 0) {
        const now = performance.now();
        current = pushPanel(panels, { rows, changes, lastLogId: last }, now, timing);
        // 帯を指している間に来た結果は、すぐにすべて見せる(止めたまま次の目的地を隠し続けない)
        if (shown.gameOver) setPausedState(false);
        else if (paused) current = revealPanels(current, now, timing);
        setPanels(current);
      }
    }
  }
  // 指したまま帯が消えると「指すのをやめた」が届かないことがあるため、帯がなくなったら止めるのをやめる
  if (paused && current.length === 0) setPausedState(false);

  useEffect(() => {
    if (paused) return;
    const due = nextDue(panels);
    if (due === null) return;
    const timer = window.setTimeout(
      () => setPanels((p) => advancePanels(p, performance.now(), timing)),
      Math.max(0, due - performance.now()),
    );
    return () => window.clearTimeout(timer);
  }, [panels, paused, timing]);

  const reveal = useCallback(
    (key: string) => setPanels((p) => revealPanels(p, performance.now(), timing, key)),
    [timing],
  );
  const dismiss = useCallback((key: string) => setPanels((p) => dismissPanel(p, key)), []);
  const clear = useCallback(() => setPanels([]), []);
  const setPaused = useCallback(
    (next: boolean) => {
      // 最終決算ではマウスの位置にかかわらず進め、帯のクリックで即発表する。
      if (shown.gameOver) return;
      setPausedState(next);
      const now = performance.now();
      setPanels((p) => (next ? revealPanels(p, now, timing) : resumePanels(p, now)));
    },
    [timing, shown.gameOver],
  );

  return { panels: current, reveal, dismiss, clear, setPaused };
}
