import type { GameState } from '../../game/types';
import type { FeedPanel } from '../results/feed';
import { reactionFor } from '../results/reaction';
import type { ResultRow } from '../results/results';
import { detectTravel } from '../turn/travel';
import type { Effect } from './effects';

function resultEffect(row: ResultRow): Effect | null {
  if (row.milestone === 'expansion') return 'reward';
  switch (row.kind) {
    case 'gameOver':
      return 'victory';
    case 'destinationReached':
      return 'reward';
    case 'bankrupt':
      return 'warning';
    case 'propertyBought':
      return 'purchase';
    case 'itemGained':
      return row.amounts.length ? 'purchase' : 'item';
    case 'itemUsed':
      return 'item';
    case 'propertiesSold':
      return 'purchase';
    case 'propertyIncome':
      return row.amounts.some(({ amount }) => amount > 0) ? 'gain' : 'news';
  }
  switch (reactionFor(row)?.expression) {
    case 'happy':
      return 'gain';
    case 'sad':
      return 'loss';
    case 'worried':
      return 'warning';
    case 'curious':
    case 'surprised':
    case 'calm':
      return 'news';
    default:
      return row.tone === 'trade' || row.tone === 'news' ? 'news' : null;
  }
}

/** 最新の帯だけを対象にする。省略で同時に見せた行は重要な1音にまとめ、古い帯の展開は鳴らさない。 */
export function resultCue(previous: FeedPanel | undefined, panel: FeedPanel | undefined) {
  if (panel === previous) return null;
  if (!panel || (previous && panel.lastLogId < previous.lastLogId)) {
    // 「結果を見る」などで優勝の行を飛ばすと、帯が閉じた時点で初めて勝者が分かる。
    return previous?.rows.slice(previous.shown).some((row) => row.kind === 'gameOver')
      ? 'victory'
      : null;
  }
  const start = previous?.key === panel.key ? previous.shown : 0;
  const fresh = panel.rows.slice(start, panel.shown).map(resultEffect);
  const priority: Effect[] = [
    'victory',
    'reward',
    'warning',
    'loss',
    'purchase',
    'gain',
    'item',
    'news',
  ];
  return priority.find((effect) => fresh.includes(effect)) ?? null;
}

export interface SoundFrame {
  shown: GameState;
  rolling: boolean;
  travel: { key: string; steps: number; timing: { stepMs: number } } | null;
  step: number;
  selected: string | null;
  panel?: FeedPanel;
}

/** 最終決算の途中では勝者を先に知らせない。「結果を見る」で帯を閉じた場合も発表済み。 */
export function musicScene({ shown, panel }: Pick<SoundFrame, 'shown' | 'panel'>) {
  const pending = panel?.rows.slice(panel.shown).some((row) => row.kind === 'gameOver');
  return shown.gameOver && !pending ? 'skyline' : 'city';
}

export type MusicScene = ReturnType<typeof musicScene>;

/** 演出の進み具合は画面から受け取る。音のためのタイマーや移動の再実行は不要。 */
export function motionCue(before: SoundFrame, now: SoundFrame): Effect | 'stop' | null {
  if (now.shown.diceRollCount > before.shown.diceRollCount) return now.rolling ? 'roll' : 'land';
  if (before.rolling && !now.rolling) return 'land';
  const { travel, step } = now;
  if (travel) {
    if (before.travel?.key !== travel.key) return 'depart';
    if (step === before.step) return null;
    if (step >= travel.steps) return 'arrive';
    // 約0.7秒以上離し、長い経路でも中間の車輪音は2回まで。
    const interval = Math.max(Math.ceil(700 / travel.timing.stepMs), Math.ceil(travel.steps / 3));
    return step % interval === 0 ? 'rail' : null;
  }
  if (detectTravel(before.shown, now.shown)) {
    // 演出なし・スキップは即着。最後の駅で停止音を出した場合は重ねない。
    return before.travel && before.step >= before.travel.steps ? null : 'arrive';
  }
  return before.travel ? 'stop' : null;
}
