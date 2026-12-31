import type { PlayerId, StationId } from '../../game/types';
import type { MotionLevel } from '../turn/motion';
import type { BalanceChange, ResultRow } from './results';

/**
 * 結果の帯の表示の進み方(1回の操作の結果を1枚にまとめ、ルールの順に1行ずつ見せ、しばらくして閉じる)。
 *
 * どれも表示のための純粋関数で、時刻は呼び出し側(performance.now())から受け取る。
 * - 新しい操作の結果が来たら、前の帯は残りの行をすぐに見せる(前の結果を飛ばして、次の目的地の表示を遅らせない)
 * - 帯は最大 MAX_PANELS 枚。あふれた古い帯から閉じる(見逃した結果はログで確かめられる)
 * - 次の目的地の行を見せるまでは、画面は到着した駅を目的地として見せ続ける(heldDestination)
 */

/** 1回の操作の結果の帯 */
export interface FeedPanel {
  /** 帯の見分け(最初の行のログ ID) */
  key: string;
  rows: ResultRow[];
  /** 見せている行の数(1 〜 rows.length) */
  shown: number;
  /** 次の行を見せる時刻。すべて見せた後は帯を閉じる時刻 */
  dueAt: number;
  /** その操作の前後での現金・総資産の変化(プレイヤー表示に添える) */
  changes: BalanceChange[];
  /** その操作で増えた最後のログの ID */
  lastLogId: number;
}

export interface FeedTiming {
  /** 行を1行ずつ見せる間隔(0 ならすべての行を一度に見せる) */
  staggerMs: number;
  /** すべて見せてから閉じるまで(1行のとき) */
  holdMs: number;
  /** 行が1行増えるごとに延ばす時間 */
  perRowMs: number;
}

export const MAX_PANELS = 2;

/** 帯を指していた間に閉じかけていたら、指すのをやめてからこれだけは残す */
export const RESUME_MS = 1500;

/**
 * 演出の設定ごとの長さ。「なし」は行を一度に見せる(読む時間は標準と同じだけ残す)。
 * 定数のオブジェクトを返すため、フックの依存に使っても毎回変わらない。
 */
const TIMINGS: Record<MotionLevel, FeedTiming> = {
  full: { staggerMs: 900, holdMs: 3200, perRowMs: 900 },
  short: { staggerMs: 450, holdMs: 2400, perRowMs: 600 },
  off: { staggerMs: 0, holdMs: 3200, perRowMs: 900 },
};

export function feedTiming(level: MotionLevel): FeedTiming {
  return TIMINGS[level];
}

/** すべての行を見せてから閉じるまでの時間 */
export function holdDuration(rows: number, timing: FeedTiming): number {
  return timing.holdMs + timing.perRowMs * Math.max(0, rows - 1);
}

/** 残りの行をすべて見せる(すでにすべて見せていれば、閉じる時刻はそのまま) */
function revealed(panel: FeedPanel, now: number, timing: FeedTiming): FeedPanel {
  if (panel.shown >= panel.rows.length) return panel;
  return {
    ...panel,
    shown: panel.rows.length,
    dueAt: now + holdDuration(panel.rows.length, timing),
  };
}

// 決算は全員分を一覧できる時間を設ける。優勝発表後の待ち時間は置かない。
function rowDelay(row: ResultRow, timing: FeedTiming) {
  return row.settlement ? timing.staggerMs * 2 : timing.staggerMs;
}

/** 新しい操作の結果の帯を加える。前の帯は残りの行をすぐに見せ、MAX_PANELS 枚を超えたら古い帯から閉じる */
export function pushPanel(
  panels: FeedPanel[],
  entry: { rows: ResultRow[]; changes: BalanceChange[]; lastLogId: number },
  now: number,
  timing: FeedTiming,
): FeedPanel[] {
  if (entry.rows.length === 0) return panels;
  const shown = timing.staggerMs > 0 ? 1 : entry.rows.length;
  // 単発の入手・使用・通常購入は短く。複数の結果や相乗効果の内訳には読む時間を残す。
  const [first] = entry.rows;
  const brief =
    entry.rows.length === 1 &&
    first.tags.length === 0 &&
    (first.kind === 'itemGained' || first.kind === 'itemUsed' || first.kind === 'propertyBought');
  const panel: FeedPanel = {
    key: String(entry.rows[0].logId),
    rows: entry.rows,
    shown,
    dueAt:
      shown < entry.rows.length
        ? now + rowDelay(first, timing)
        : now + (brief ? timing.holdMs * 0.75 : holdDuration(entry.rows.length, timing)),
    changes: entry.changes,
    lastLogId: entry.lastLogId,
  };
  if (entry.rows.some((row) => row.settlement || row.kind === 'gameOver')) return [panel];
  const previous = panels.map((p) => revealed(p, now, timing));
  return [...previous, panel].slice(-MAX_PANELS);
}

/** 時刻 now までに来た予定を進める(次の行を見せる・閉じる) */
export function advancePanels(panels: FeedPanel[], now: number, timing: FeedTiming): FeedPanel[] {
  let changed = false;
  const next: FeedPanel[] = [];
  for (const panel of panels) {
    let current = panel;
    while (current.dueAt <= now && current.shown < current.rows.length) {
      const shown = current.shown + 1;
      current = {
        ...current,
        shown,
        dueAt:
          shown < current.rows.length
            ? current.dueAt + rowDelay(current.rows[shown - 1], timing)
            : current.dueAt + holdDuration(current.rows.length, timing),
      };
    }
    if (current !== panel) changed = true;
    if (current.shown >= current.rows.length && current.dueAt <= now) {
      changed = true;
      continue;
    }
    next.push(current);
  }
  return changed ? next : panels;
}

/* 最終決算・破産の発表後、優勝の行と同時に結果画面と音楽を切り替える。 */
export function awaitingVictory(panel?: FeedPanel) {
  return panel?.rows.slice(panel.shown).some((row) => row.kind === 'gameOver') ?? false;
}

/** 次の予定の時刻(帯がなければ null) */
export function nextDue(panels: FeedPanel[]): number | null {
  return panels.length === 0 ? null : Math.min(...panels.map((p) => p.dueAt));
}

/** 帯の残りの行をすぐに見せる(key を省くとすべての帯) */
export function revealPanels(
  panels: FeedPanel[],
  now: number,
  timing: FeedTiming,
  key?: string,
): FeedPanel[] {
  return panels.map((p) => (key === undefined || p.key === key ? revealed(p, now, timing) : p));
}

export function dismissPanel(panels: FeedPanel[], key: string): FeedPanel[] {
  return panels.filter((p) => p.key !== key);
}

/** 帯を指すのをやめたとき: 閉じかけていた帯を少しだけ残す */
export function resumePanels(panels: FeedPanel[], now: number): FeedPanel[] {
  return panels.map((p) =>
    p.shown >= p.rows.length && p.dueAt < now + RESUME_MS ? { ...p, dueAt: now + RESUME_MS } : p,
  );
}

/** 帯のうち、見せている行 */
export function visibleRows(panel: FeedPanel): ResultRow[] {
  return panel.rows.slice(0, panel.shown);
}

/**
 * 次の目的地の行をまだ見せていなければ、その前の目的地(到着した駅)。
 * 画面はこれを目的地として見せ続け、報酬より先に次の目的地を見せない。
 */
export function heldDestination(panels: FeedPanel[]): StationId | null {
  for (const panel of panels) {
    const pending = panel.rows
      .slice(panel.shown)
      .find((row) => row.previousDestinationId !== undefined);
    if (pending?.previousDestinationId) return pending.previousDestinationId;
  }
  return null;
}

/**
 * まだ見せていない行の手前までのログ ID(すべて見せていれば null)。
 * ヘッダーの最新のできごととログの一覧は、これより後のログを先に見せない。
 */
export function revealedLogLimit(panels: FeedPanel[]): number | null {
  let limit: number | null = null;
  for (const panel of panels) {
    if (panel.shown >= panel.rows.length) continue;
    const id = panel.rows[panel.shown].logId - 1;
    limit = limit === null ? id : Math.min(limit, id);
  }
  return limit;
}

/** 盤面で強調する駅(見せている目的地の行。到着した駅と次の目的地) */
export interface FeedHighlight {
  key: string;
  stationId: StationId;
  tone: 'goal' | 'next';
  playerId?: PlayerId;
}

/** いちばん新しい帯の、見せている目的地の行から盤面の強調を作る */
export function feedHighlights(panels: FeedPanel[]): FeedHighlight[] {
  const panel = panels[panels.length - 1];
  if (!panel) return [];
  return visibleRows(panel).flatMap((row): FeedHighlight[] => {
    if (!row.stationId) return [];
    if (row.kind === 'destinationReached') {
      return [
        { key: `${row.logId}`, stationId: row.stationId, tone: 'goal', playerId: row.playerId },
      ];
    }
    if (row.kind === 'destinationChanged') {
      return [{ key: `${row.logId}`, stationId: row.stationId, tone: 'next' }];
    }
    return [];
  });
}
