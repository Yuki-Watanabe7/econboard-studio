import type { PropertyCategory } from '../../game/types';

export interface CategoryStyle {
  label: string;
  /** 絵柄の題材(読み上げ・凡例の補足) */
  motif: string;
  /** パネルの絵札の地色 */
  color: string;
}

/**
 * 物件カテゴリの表示。どのシナリオでもカテゴリ単位で同じ絵柄を使い、物件ごとの個別イラストは持たない。
 * 盤面の物件駅・凡例・物件一覧・到着プレビュー・プレイヤーの保有表示で共通。
 */
export const CATEGORY_STYLES: Record<PropertyCategory, CategoryStyle> = {
  food: { label: '飲食', motif: '湯気の立つどんぶり', color: '#e0793c' },
  tourism: { label: '観光', motif: '観覧車', color: '#2d9fb3' },
  industry: { label: '工業', motif: 'のこぎり屋根の工場', color: '#6f7f99' },
  retail: { label: '小売', motif: '日よけのある商店', color: '#d4588a' },
  tech: { label: 'テック', motif: '電波の出るオフィスビル', color: '#5b6ef0' },
  finance: { label: '金融', motif: '列柱のある銀行', color: '#187553' },
  realEstate: { label: '不動産', motif: '屋根と鍵穴', color: '#a44d35' },
  logistics: { label: '物流', motif: '配送トラック', color: '#196f96' },
  education: { label: '教育', motif: '開いた本', color: '#8445a0' },
};

/** 盤面・一覧に並べる順 */
export const CATEGORY_ORDER = Object.keys(CATEGORY_STYLES) as PropertyCategory[];

const UNKNOWN_STYLE: CategoryStyle = { label: '物件', motif: '建物', color: '#5a6789' };

/** 未知のカテゴリ(将来データ側で追加されたもの)は共通の建物として表示する */
export function categoryStyle(category: string): CategoryStyle {
  return (CATEGORY_STYLES as Record<string, CategoryStyle>)[category] ?? UNKNOWN_STYLE;
}

export function isKnownCategory(category: string): category is PropertyCategory {
  return category in CATEGORY_STYLES;
}

/** 業種ごとの件数。並びは CATEGORY_ORDER の順で、未知の業種は後ろ(現れた順) */
export function countByCategory(
  properties: { category: string }[],
): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const property of properties) {
    counts.set(property.category, (counts.get(property.category) ?? 0) + 1);
  }
  const order = (category: string) => {
    const i = (CATEGORY_ORDER as string[]).indexOf(category);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => order(a.category) - order(b.category));
}
