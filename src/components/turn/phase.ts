import type { GameState } from '../../game/types';

/**
 * 画面から見た手番の段階。ゲーム層の turnStage に、画面だけの「サイコロが転がっている最中」を加えたもの。
 * - start: 手番開始(アイテムを使う・サイコロを振る)
 * - rolling: サイコロが転がっている(出目は決まっているが、まだ見せない。候補も出さない)
 * - choose: 出目が確定し、行き先を選ぶ
 * - arrived: 到着後の行動(物件・ショップなど)を終えたらターン終了
 * - over: ゲーム終了
 */
export type TurnPhase = 'start' | 'rolling' | 'choose' | 'arrived' | 'over';

export function turnPhase(
  G: Pick<GameState, 'gameOver' | 'turnStage'>,
  rolling: boolean,
): TurnPhase {
  if (G.gameOver) return 'over';
  switch (G.turnStage) {
    case 'idle':
      return 'start';
    case 'awaitingDestination':
      return rolling ? 'rolling' : 'choose';
    case 'arrived':
      return 'arrived';
  }
}

/** 手番の流れの表示(手番開始 → サイコロ → 行き先 → 到着後 → 手番終了) */
export const TURN_STEPS: { id: Exclude<TurnPhase, 'over'> | 'end'; label: string }[] = [
  { id: 'start', label: '手番開始' },
  { id: 'rolling', label: 'サイコロ' },
  { id: 'choose', label: '行き先' },
  { id: 'arrived', label: '到着後' },
  { id: 'end', label: '手番終了' },
];

/** 今の段階が手番の流れの何番目か(ゲーム終了後は -1) */
export function turnStepIndex(phase: TurnPhase): number {
  return TURN_STEPS.findIndex((s) => s.id === phase);
}
