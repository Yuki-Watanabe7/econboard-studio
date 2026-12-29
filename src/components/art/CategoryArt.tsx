import type { CSSProperties, ReactNode } from 'react';
import { ArtTile } from './ArtTile';
import { categoryStyle, isKnownCategory } from './categories';
import type { PropertyCategory } from '../../game/types';

/**
 * 物件カテゴリのグリフ(24×24 の線画、currentColor)。すべて独自に描いた街の建物・風景で、
 * 小さく描いても輪郭(どんぶり・観覧車・のこぎり屋根・日よけ・電波の出るビル)で見分けられるようにしている。
 */
const GLYPHS: Record<PropertyCategory | 'building', ReactNode> = {
  food: (
    <>
      <path d="M3.5 12.5h17a8.5 7.5 0 0 1-17 0z" />
      <path d="M9 20.2l-.6 1.3h7.2l-.6-1.3" />
      <path d="M12.8 10.4 19.6 3.4M15.4 10.8 21 5.2" />
      <path d="M7 9.6c-1-1.3 1-2.1 0-3.6M10 9.6c-1-1.3 1-2.1 0-3.6" />
    </>
  ),
  tourism: (
    <>
      <circle cx="12" cy="10" r="7" />
      <path d="M12 3v14M5.94 6.5l12.12 7M5.94 13.5l12.12-7" />
      <path d="M8.6 21.5 12 10l3.4 11.5M6 21.5h12" />
      <circle cx="12" cy="10" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  industry: (
    <>
      <path d="M3 21V11.5l4.5 3v-3l4.5 3v-3l4.5 3V4.5H20V21z" />
      <path d="M6.3 18h2M10.8 18h2" />
      <path d="M17.6 2.6a1.5 1.5 0 0 1 2.7-.8 1.4 1.4 0 0 1 2.1 1.2" />
      <path d="M1.5 21h21" />
    </>
  ),
  retail: (
    <>
      <path d="M4.6 4h14.8l1.9 5H2.7z" />
      <path d="M2.7 9a2.33 2.33 0 0 0 4.65 0 2.33 2.33 0 0 0 4.65 0 2.33 2.33 0 0 0 4.65 0 2.33 2.33 0 0 0 4.65 0" />
      <path d="M9.4 4 8.7 9M14.6 4l.7 5" />
      <path d="M4.5 12v9h15v-9" />
      <path d="M10 21v-5.2h4V21M2.5 21h19" />
    </>
  ),
  tech: (
    <>
      <path d="M8 21V10.5l4-2 4 2V21" />
      <path d="M10.3 13.5h3.4M10.3 16.5h3.4" />
      <path d="M16 21v-6.5h3.8V21M8 21v-4.5H4.2V21M2.5 21h19" />
      <path d="M9.4 5a3.7 3.7 0 0 1 5.2 0M7.1 2.9a7 7 0 0 1 9.8 0" />
      <circle cx="12" cy="7.2" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  finance: (
    <>
      <path d="M2 8 12 3l10 5H2ZM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20" />
    </>
  ),
  realEstate: (
    <>
      <path d="m2 11 10-9 10 9M5 9v12h14V9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 14v3" />
    </>
  ),
  logistics: (
    <>
      <path d="M4 18H2V5h13v13H9m6-9h4l3 5v4h-1m-5 0h-1m1-4h6" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="18.5" cy="18" r="2.5" />
    </>
  ),
  education: (
    <>
      <path d="M12 7Q7 4 2 5v14q5-1 10 2 5-3 10-2V5q-5-1-10 2v14" />
      <path d="m5 10 4 1m6 0 4-1" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V7l7-3v17M11 21V9l9 3v9M2.5 21h19" />
      <path d="M7 9.5v.01M7 13v.01M7 16.5v.01M14.5 14v.01M17 14v.01M14.5 17.5v.01M17 17.5v.01" />
    </>
  ),
};

interface CategoryGlyphProps {
  /** 物件カテゴリ。未知のカテゴリや省略時は共通の建物 */
  category?: string;
  strokeWidth?: number;
}

/** SVG の中に置くカテゴリのグリフ(24×24 の座標、色は親の color を継ぐ) */
export function CategoryGlyph({ category, strokeWidth = 1.9 }: CategoryGlyphProps) {
  const key = category && isKnownCategory(category) ? category : 'building';
  return (
    <g
      className={`category-glyph category-glyph--${key}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {GLYPHS[key]}
    </g>
  );
}

interface CategoryIconProps {
  category: string;
  size?: number;
  className?: string;
  /** 指定すると読み上げ対象になる(省略時は装飾として隠す) */
  label?: string;
}

/** 文中・チップに置く小さなカテゴリ記号(色は文字色を継ぐ) */
export function CategoryIcon({ category, size = 16, className, label }: CategoryIconProps) {
  return (
    <svg
      className={className ? `category-icon ${className}` : 'category-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <CategoryGlyph category={category} />
    </svg>
  );
}

/** 物件カテゴリの絵札(物件一覧・到着プレビュー) */
export function CategoryTile({
  category,
  size = 44,
  className,
}: {
  category: string;
  size?: number;
  className?: string;
}) {
  const style = categoryStyle(category);
  return (
    <ArtTile
      color={style.color}
      size={size}
      variant="scene"
      className={className}
      label={`${style.label}(${style.motif})`}
    >
      <CategoryGlyph category={category} strokeWidth={1.7} />
    </ArtTile>
  );
}

/** 物件の業種(記号と名前のチップ)。物件一覧・到着プレビューで共通 */
export function CategoryBadge({ category }: { category: string }) {
  const style = categoryStyle(category);
  return (
    <span className="category-badge" style={{ '--chip-color': style.color } as CSSProperties}>
      <CategoryIcon category={category} size={13} />
      {style.label}
    </span>
  );
}
