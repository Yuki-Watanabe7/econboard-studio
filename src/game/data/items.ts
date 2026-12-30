import type { ItemDefinition, ItemId, ShopOffer } from '../types';

export const sampleItems: ItemDefinition[] = [
  {
    id: 'grant-cash-small',
    name: '臨時収入の書類',
    description: '振る前に現金を500G受け取る。投資資金や支払いの備えに。',
    usableTimings: ['beforeRoll'],
    effect: { type: 'grantCash', amount: 500 },
  },
  {
    id: 'double-dice',
    name: 'ダブルダイス',
    description:
      '通常のサイコロの代わりにサイコロを2個振り、合計の歩数で移動する。手番開始時(サイコロを振る前)に使用できる。',
    usableTimings: ['beforeRoll'],
    effect: { type: 'multiRoll', diceCount: 2 },
  },
  {
    id: 'triple-dice',
    name: 'トリプルダイス',
    description:
      '通常のサイコロの代わりにサイコロを3個振り、合計の歩数で移動する。手番開始時(サイコロを振る前)に使用できる。',
    usableTimings: ['beforeRoll'],
    effect: { type: 'multiRoll', diceCount: 3 },
  },
  {
    id: 'reroll-dice',
    name: 'サイコロの振り直し',
    description:
      '直前に振ったサイコロ(個数はそのまま)を振り直し、移動候補を再計算する。サイコロを振った後、行き先を選ぶ前に使用できる。',
    usableTimings: ['afterRoll'],
    effect: { type: 'rerollDice' },
  },
  {
    id: 'one-less',
    name: '一歩手前の切符',
    description: '出目の合計が2以上なら、移動を1歩短縮。この出目で1回限り。振り直すと短縮は失効。',
    usableTimings: ['afterRoll'],
    effect: { type: 'shortenMove' },
  },
  {
    id: 'investment-coupon',
    name: '物件購入優待券',
    description:
      '到着後に使うと、この手番で次に買う物件1件が10%引き(最大900G)。使った手番を終えると失効。',
    usableTimings: ['afterArrival'],
    effect: { type: 'purchaseDiscount', limit: 900 },
  },
];

// 同じIDを複数入れて抽選の重みを表す。乱数は従来どおり1回だけ使う。
export const itemMassPool: ItemId[] = [
  'grant-cash-small',
  'double-dice',
  'double-dice',
  'triple-dice',
  'reroll-dice',
  'reroll-dice',
  'one-less',
  'investment-coupon',
];

// 共通の価格表。現金を受け取る書類は入手マス・初期配布専用。
export const shopOffers: ShopOffer[] = [
  { itemId: 'double-dice', price: 450 },
  { itemId: 'triple-dice', price: 800 },
  { itemId: 'reroll-dice', price: 350 },
  { itemId: 'one-less', price: 550 },
  { itemId: 'investment-coupon', price: 400 },
];

export function shopStock(...ids: ItemId[]): ShopOffer[] {
  return ids.map((id) => {
    const offer = shopOffers.find((o) => o.itemId === id);
    if (!offer) throw new Error(`ショップ価格が未定義: ${id}`);
    return offer;
  });
}
