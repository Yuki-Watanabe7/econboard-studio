import type { StationType } from '../game/types';
import { CategoryGlyph } from './art/CategoryArt';
import { STATION_TYPE_STYLES } from './constants';
import type { MarkerKind } from './map/markers';

/** 物件の業種のグリフを、原点中心・一辺 size の正方形に収めて描く */
function CategoryMark({ category, size }: { category?: string; size: number }) {
  const k = size / 24;
  return (
    <g className="station-category" transform={`translate(${-size / 2} ${-size / 2}) scale(${k})`}>
      <CategoryGlyph category={category} strokeWidth={1.7 / k} />
    </g>
  );
}

const SHAPES: Record<Exclude<MarkerKind, 'plain' | 'property' | 'cashEvent'>, string> = {
  event: 'M0 -15 L15 0 L0 15 L-15 0 Z',
  item: 'M0 -14 L12.1 -7 L12.1 7 L0 14 L-12.1 7 L-12.1 -7 Z',
  shop: 'M0 -14.5 L12.5 -5 L12.5 11.5 L-12.5 11.5 L-12.5 -5 Z',
};

/**
 * 駅種別のピクトグラム(白の線画、原点中心・約14×14)。形(ひし形・硬貨・六角形・家形)と組み合わせ、
 * 色を見分けにくくても種別が分かるようにする。
 * - 経済イベント: 上下する相場の矢印 / 所持金イベント: 増減の矢印
 * - アイテム: 贈り物の箱 / ショップ: 買い物袋
 */
const PICTOGRAMS: Record<Exclude<StationType, 'normal'>, { d: string; dy?: number }> = {
  event: { d: 'M-6.5 4.2 -2.4 -0.4 0.7 2.6 6.2 -3.6M2.4 -3.9H6.4V0.1' },
  cashEvent: { d: 'M-3.4 5.6V-5.2M-6.4 -2.2-3.4 -5.2-.4 -2.2M3.4 -5.6V5.2M.4 2.2 3.4 5.2 6.4 2.2' },
  item: {
    d: 'M-5.6 -1.2H5.6V5.8H-5.6ZM-6.8 -4.4H6.8V-1.2H-6.8ZM0 -4.4V5.8M0 -4.4C-1 -7.2-4.6 -7.6-4 -5.3-3.7 -4.4-1.9 -4.4 0 -4.4ZM0 -4.4C1 -7.2 4.6 -7.6 4 -5.3 3.7 -4.4 1.9 -4.4 0 -4.4Z',
    dy: 0.6,
  },
  shop: { d: 'M-5.6 -1.6H5.6L4.8 6.4H-4.8ZM-2.6 -1.6V-3.4A2.6 2.6 0 0 1 2.6 -3.4V-1.6', dy: 1.4 },
};

/**
 * 駅マークの形だけを原点中心に描く(盤面・凡例・一覧で共通)。
 * - 物件駅は白い角丸の四角に、駅にある物件の主な業種の絵柄(category)を描く
 * - 種別のある駅は形とピクトグラムで描き、物件もあれば左上に業種の小さな印を添える
 */
export function StationMark({
  kind,
  hasProperties,
  category,
}: {
  kind: MarkerKind;
  hasProperties?: boolean;
  /** 物件の主な業種。省略時は共通の建物の絵柄 */
  category?: string;
}) {
  if (kind === 'plain') return <circle r={9} className="station-shape station-shape--plain" />;
  if (kind === 'property') {
    return (
      <>
        <rect
          x={-12}
          y={-12}
          width={24}
          height={24}
          rx={5}
          className="station-shape station-shape--property"
        />
        <CategoryMark category={category} size={17} />
      </>
    );
  }
  const style = STATION_TYPE_STYLES[kind];
  const pictogram = PICTOGRAMS[kind];
  return (
    <>
      {kind === 'cashEvent' ? (
        <>
          <circle r={13} className="station-shape" style={{ fill: style.color }} />
          <circle r={10} className="station-coin-rim" />
        </>
      ) : (
        <path d={SHAPES[kind]} className="station-shape" style={{ fill: style.color }} />
      )}
      <path
        d={pictogram.d}
        transform={pictogram.dy ? `translate(0 ${pictogram.dy})` : undefined}
        className="station-pictogram"
      />
      {hasProperties && (
        <g transform="translate(-11.5 -11.5)">
          <circle r={7.5} className="station-shape station-shape--property station-badge" />
          <CategoryMark category={category} size={10} />
        </g>
      )}
    </>
  );
}

/** 凡例・一覧に置く小さな駅マーク */
export function StationMarkIcon({
  kind,
  category,
  size = 20,
}: {
  kind: MarkerKind;
  category?: string;
  size?: number;
}) {
  return (
    <svg
      className="station-mark-icon"
      width={size}
      height={size}
      viewBox="-17 -17 34 34"
      aria-hidden="true"
    >
      <StationMark kind={kind} category={category} />
    </svg>
  );
}
