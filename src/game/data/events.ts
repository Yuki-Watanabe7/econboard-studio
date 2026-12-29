import type { EconomicEvent } from '../types';

/** 固定の経済イベント定義。将来はここを編集・追加してイベントを増やす */
export const sampleEvents: EconomicEvent[] = [
  {
    id: 'ev-bayside-boom',
    forecastHeadline: '海外からの貨物予約が増加。港の取引は活発になるか',
    name: 'ベイサイド好況',
    description: '港湾地区の貿易が活発化。ベイサイド地域の物件収益率が12ヶ月間 1.5 倍になる。',
    effects: [{ target: { type: 'region', id: 'bayside' }, yieldMultiplier: 1.5 }],
    durationMonths: 12,
  },
  {
    id: 'ev-retail-slump',
    forecastHeadline: '家計調査で買い控えの兆し。小売店の先行きに懸念',
    name: '小売不況',
    description: '消費の冷え込みにより、小売(retail)物件の評価額が6ヶ月間 0.7 倍になる。',
    effects: [{ target: { type: 'category', id: 'retail' }, valueMultiplier: 0.7 }],
    durationMonths: 6,
  },
];
