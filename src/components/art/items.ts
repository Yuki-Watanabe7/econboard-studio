import type { ItemDefinition } from '../../game/types';

/**
 * アイテムの絵柄の種類。アイテム ID ではなく効果の種類から決めるため、
 * 同じ効果のアイテムを追加すれば(どのシナリオでも)自動で同じ絵柄になる。
 */
export type ItemArtKind = 'cash' | 'dice' | 'reroll' | 'ticket' | 'coupon' | 'gift';

export interface ItemArt {
  kind: ItemArtKind;
  /** dice のときに描くサイコロの数(2〜3) */
  diceCount: number;
  /** 絵札の地色 */
  color: string;
  /** 絵柄の題材(読み上げ) */
  motif: string;
}

export function itemArt(definition: Pick<ItemDefinition, 'effect'>): ItemArt {
  const { effect } = definition;
  switch (effect.type) {
    case 'grantCash':
      return { kind: 'cash', diceCount: 0, color: '#c08a1e', motif: '書類と硬貨' };
    case 'multiRoll': {
      const diceCount = Math.min(3, Math.max(2, effect.diceCount));
      return { kind: 'dice', diceCount, color: '#7c5cdb', motif: `サイコロ${diceCount}個` };
    }
    case 'shortenMove':
      return { kind: 'ticket', diceCount: 0, color: '#137f80', motif: '切符とマイナス記号' };
    case 'purchaseDiscount':
      return { kind: 'coupon', diceCount: 0, color: '#b85439', motif: '値札と割引記号' };
    case 'rerollDice':
      return { kind: 'reroll', diceCount: 0, color: '#3a83cf', motif: '振り直しの矢印とサイコロ' };
    default:
      return { kind: 'gift', diceCount: 0, color: '#7c5cdb', motif: '贈り物の箱' };
  }
}
