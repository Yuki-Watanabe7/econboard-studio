import type { CashEvent, EconomicEvent } from '../../types';

export const economicEvents: EconomicEvent[] = [
  {
    id: 'tokyo-ev-morning-market',
    forecastHeadline: '台東区の朝市巡り、参加店が増える見通し',
    name: '朝市はしご帳',
    description:
      '【架空ニュース】上野の乾物屋が始めた朝市帳に、浅草の宿や蔵前の工房も参加。台東区の物件の収益が6か月間1.1倍になる。',
    effects: [{ target: { type: 'region', id: '台東区' }, yieldMultiplier: 1.1 }],
    durationMonths: 6,
  },
  {
    id: 'tokyo-ev-quayside-repairs',
    forecastHeadline: '江東区で荷さばき場の改修案。配送費が上がる恐れ',
    name: '運河沿いの荷さばき場が改修へ',
    description:
      '【架空ニュース】豊洲の魚も新木場の木材も、仮の荷さばき場を回って届く。配送費がかさみ、江東区の物件の収益が4か月間0.9倍になる。',
    effects: [{ target: { type: 'region', id: '江東区' }, yieldMultiplier: 0.9 }],
    durationMonths: 4,
  },
  {
    id: 'tokyo-ev-farm-stalls',
    forecastHeadline: '練馬区の軒先市に出店の問い合わせが相次ぐ',
    name: '畑と団地をつなぐ軒先市',
    description:
      '【架空ニュース】練馬の直売所と光が丘の商店を結ぶ軒先市が評判を呼び、出店希望が増えた。練馬区の物件の評価額が4か月間1.05倍になる。',
    effects: [{ target: { type: 'region', id: '練馬区' }, valueMultiplier: 1.05 }],
    durationMonths: 4,
  },
  {
    id: 'tokyo-ev-showroom-vacancies',
    forecastHeadline: '中央区の展示会に延期案。空き区画が増える恐れ',
    name: '展示即売会の端境期',
    description:
      '【架空ニュース】銀座と日本橋で展示即売会の日程が翌期にずれ、空き区画が目立つ。中央区の物件の評価額が3か月間0.95倍になる。',
    effects: [{ target: { type: 'region', id: '中央区' }, valueMultiplier: 0.95 }],
    durationMonths: 3,
  },
  {
    id: 'tokyo-ev-matinee-pass',
    forecastHeadline: '昼旅手帳の予約が好調。観光需要に回復の兆し',
    name: '沿線の昼旅手帳',
    description:
      '【架空ニュース】小劇場の昼公演や水辺の舟遊びを巡る手帳が旅人に好評。観光物件の評価額が4か月間1.05倍になる。',
    effects: [{ target: { type: 'category', id: 'tourism' }, valueMultiplier: 1.05 }],
    durationMonths: 4,
  },
  {
    id: 'tokyo-ev-crate-shortage',
    forecastHeadline: '通い箱の返却が滞り、町工場と倉庫で費用増の懸念',
    name: '通い箱の返却遅れ',
    description:
      '【架空ニュース】町工場と湾岸の倉庫を行き来する通い箱が足りず、代わりの箱代がかさむ。工業・物流物件の収益が4か月間0.9倍になる。',
    effects: [
      { target: { type: 'category', id: 'industry' }, yieldMultiplier: 0.9 },
      { target: { type: 'category', id: 'logistics' }, yieldMultiplier: 0.9 },
    ],
    durationMonths: 4,
  },
  {
    id: 'tokyo-ev-order-systems',
    forecastHeadline: '問屋街が端末更新を検討。開発各社に受注の期待',
    name: '問屋街が発注端末を一新',
    description:
      '【架空ニュース】問屋街から発注システムの注文が相次ぎ、沿線の開発会社に仕事が舞い込んだ。テック物件の収益が6か月間1.1倍になる。',
    effects: [{ target: { type: 'category', id: 'tech' }, yieldMultiplier: 1.1 }],
    durationMonths: 6,
  },
  {
    id: 'tokyo-ev-shopfronts',
    forecastHeadline: '沿線の客足が鈍化。小売店の出店計画に暗雲',
    name: '駅前の出店見送り',
    description:
      '【架空ニュース】沿線の買い物客が財布のひもを締め、専門店が新しい売り場の開設を見送った。小売物件の評価額が3か月間0.95倍になる。',
    effects: [{ target: { type: 'category', id: 'retail' }, valueMultiplier: 0.95 }],
    durationMonths: 3,
  },
];

export const cashEvents: CashEvent[] = [
  {
    id: 'tokyo-cash-walk-map',
    name: '下町散策地図の原稿料',
    description:
      '【ゲーム内の架空の出来事】蔵前の工房と浅草の宿を巡る散策地図を描き、原稿料600Gを受け取る。',
    effect: { type: 'income', amount: 600 },
  },
  {
    id: 'tokyo-cash-stall-fee',
    name: '沿線朝市の出店料',
    description:
      '【ゲーム内の架空の出来事】沿線朝市に自分の屋台を出し、一区画の使用料300Gを支払う。',
    effect: { type: 'payment', amount: 300 },
  },
  {
    id: 'tokyo-cash-signs',
    name: '駅からの案内板の掛け替え',
    description:
      '【ゲーム内の架空の出来事】最寄り駅からの案内板を新調し、保有物件1件につき80Gを支払う。',
    effect: { type: 'paymentPerProperty', amountPerProperty: 80 },
  },
  {
    id: 'tokyo-cash-map-dues',
    name: '沿線案内所の運営分担金',
    description:
      '【ゲーム内の架空の出来事】共同案内所を営む沿線の商店が資金を出し合う。自分の総資産の1%を支払う。',
    effect: { type: 'paymentNetWorthRate', rate: 0.01 },
  },
  {
    id: 'tokyo-cash-cart-grant',
    name: '商店街の仕入れ応援金',
    description:
      '【ゲーム内の架空の出来事】商店街が次の仕入れ代を応援。現金が最も少ない未破産のプレイヤーが700Gを受け取る。',
    effect: { type: 'incomeToPoorest', amount: 700 },
  },
];
