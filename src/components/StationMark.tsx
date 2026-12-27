import { STATION_TYPE_STYLES } from './constants';
import type { MarkerKind } from './map/markers';

/** 建物の印(物件のある駅) */
function Building({ scale = 1 }: { scale?: number }) {
  return (
    <path
      className="station-building"
      transform={scale === 1 ? undefined : `scale(${scale})`}
      d="M-6 7V-3l4-2.5V7M-2 7V-6.5L6-3V7M-4.5 -1h1.2M-4.5 2h1.2M0.5 -2.5h1.4M0.5 0.5h1.4M3.2 -1.2h1.2M3.2 1.8h1.2M0.5 3.5h1.4"
    />
  );
}

const SHAPES: Record<Exclude<MarkerKind, 'plain' | 'property'>, string> = {
  event: 'M0 -15 L15 0 L0 15 L-15 0 Z',
  item: 'M0 -14 L12.1 -7 L12.1 7 L0 14 L-12.1 7 L-12.1 -7 Z',
  shop: 'M0 -14.5 L12.5 -5 L12.5 11.5 L-12.5 11.5 L-12.5 -5 Z',
  cashEvent: '',
};

/**
 * 駅マークの形だけを原点中心に描く(盤面・凡例・一覧で共通)。
 * hasProperties は種別のある駅に物件もあるときの小さな印に使う。
 */
export function StationMark({
  kind,
  hasProperties,
}: {
  kind: MarkerKind;
  hasProperties?: boolean;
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
        <Building />
      </>
    );
  }
  const style = STATION_TYPE_STYLES[kind];
  return (
    <>
      {kind === 'cashEvent' ? (
        <>
          <circle r={13} className="station-shape" style={{ fill: style.color }} />
          <circle r={9.5} className="station-coin-rim" />
        </>
      ) : (
        <path d={SHAPES[kind]} className="station-shape" style={{ fill: style.color }} />
      )}
      <text y={kind === 'shop' ? 6.5 : 5} textAnchor="middle" className="station-glyph">
        {style.glyph}
      </text>
      {hasProperties && (
        <g transform="translate(11 11)">
          <circle r={7.5} className="station-shape station-shape--property" />
          <Building scale={0.62} />
        </g>
      )}
    </>
  );
}

/** 凡例・一覧に置く小さな駅マーク */
export function StationMarkIcon({ kind, size = 20 }: { kind: MarkerKind; size?: number }) {
  return (
    <svg
      className="station-mark-icon"
      width={size}
      height={size}
      viewBox="-17 -17 34 34"
      aria-hidden="true"
    >
      <StationMark kind={kind} />
    </svg>
  );
}
