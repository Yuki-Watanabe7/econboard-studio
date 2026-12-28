import type { GameState } from '../../game/types';

/**
 * 画面から見た手番の段階。ゲーム層の turnStage に、画面だけの「サイコロが転がっている最中」「移動している最中」を加えたもの。
 * - start: 手番開始(アイテムを使う・サイコロを振る)
 * - rolling: サイコロが転がっている(出目は決まっているが、まだ見せない。候補も出さない)
 * - choose: 出目が確定し、行き先を選ぶ
 * - moving: 行き先へ移動している(到着は決まっているが、駒が経路を進み終えるまで到着後の操作は受け付けない)
 * - arrived: 到着後の行動(物件・ショップなど)を終えたらターン終了
 * - over: ゲーム終了
 */
export type TurnPhase = 'start' | 'rolling' | 'choose' | 'moving' | 'arrived' | 'over';

/**
 * traveling は移動の演出の最中か。到着の効果でゲームが終わった場合も、駒が着くまでは移動中として見せる
 * (演出は moveTo で到着した直後にしか始まらないため、ほかの段階では false)。
 */
export function turnPhase(
  G: Pick<GameState, 'gameOver' | 'turnStage'>,
  rolling: boolean,
  traveling = false,
): TurnPhase {
  if (traveling) return 'moving';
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

/** 手番の流れの表示(手番開始 → サイコロ → 行き先 → 移動 → 到着後 → 手番終了) */
export const TURN_STEPS: { id: Exclude<TurnPhase, 'over'> | 'end'; label: string }[] = [
  { id: 'start', label: '手番開始' },
  { id: 'rolling', label: 'サイコロ' },
  { id: 'choose', label: '行き先' },
  { id: 'moving', label: '移動' },
  { id: 'arrived', label: '到着後' },
  { id: 'end', label: '手番終了' },
];

/** 今の段階が手番の流れの何番目か(ゲーム終了後は -1) */
export function turnStepIndex(phase: TurnPhase): number {
  return TURN_STEPS.findIndex((s) => s.id === phase);
}
