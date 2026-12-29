import type { FocusEvent, KeyboardEvent } from 'react';
import type { PlayerId, Station } from '../game/types';
import { playerColor } from './constants';
import type { PlacedLabel } from './map/labels';
import { markerKind, markerRadius, type MarkerKind } from './map/markers';
import { StationMark } from './StationMark';

/** 所有状況の玉を並べる高さ(駅マークの下辺に重ねる)。駅名の位置計算に響かないよう半径の内側に置く */
const PIP_Y: Record<MarkerKind, number> = {
  plain: 8,
  property: 12,
  event: 12.5,
  cashEvent: 11.5,
  item: 12,
  shop: 11.5,
};
const PIP_SPACING = 7.6;

/**
 * 駅にある物件の所有状況(物件1件につき玉1つ)。所有者のプレイヤー色で塗り、未所有は白抜き。
 * 盤面を埋め尽くさないよう、駅マークの下辺に小さく重ねる。
 */
function OwnershipPips({ kind, owners }: { kind: MarkerKind; owners: (PlayerId | null)[] }) {
  // 4件でも3件のときと同じ幅に収め、左右の駅名に重ねない。
  const spacing = owners.length > 3 ? (2 * PIP_SPACING) / (owners.length - 1) : PIP_SPACING;
  const start = -((owners.length - 1) * spacing) / 2;
  return (
    <g className="station-pips" transform={`translate(0 ${PIP_Y[kind]})`}>
      {owners.map((owner, i) => (
        <circle
          key={i}
          cx={start + i * spacing}
          r={Math.min(3.4, (spacing - 1) / 2)}
          className={owner ? 'station-pip station-pip--owned' : 'station-pip'}
          style={owner ? { fill: playerColor(owner) } : undefined}
        />
      ))}
    </g>
  );
}

interface StationViewProps {
  station: Station;
  /** 引いた表示で駅マークを大きくする倍率 */
  markScale: number;
  /** 駅名の位置。undefined なら駅名を出さない(混み合う縮尺のとき。マークと説明文は残す) */
  label?: PlacedLabel;
  fontSize: number;
  /** 移動先を選んでいる最中か */
  choosing: boolean;
  isCandidate: boolean;
  /** 選択中(移動先の候補として見ている駅、または情報を表示中の駅) */
  isSelected: boolean;
  isDestination: boolean;
  /** 駅にある物件の主な業種(物件駅の絵柄)。省略時は共通の建物 */
  category?: string;
  /** 駅にある物件の所有者(物件の順、未所有は null)。省略時は所有状況を出さない */
  owners?: (PlayerId | null)[];
  /**
   * 保有物件を見ているプレイヤー。この駅に1件でも持っていれば、そのプレイヤー色の輪で囲む
   * (駅の物件をすべて持っていれば実線、一部なら破線)
   */
  ownerHighlightId?: PlayerId | null;
  /** 読み上げ・ツールチップ用の説明(種別・物件数など) */
  description: string;
  onSelect?: (stationId: string) => void;
  onFocusCandidate?: (stationId: string, event: FocusEvent) => void;
  /** 移動候補を指したとき・指すのをやめたとき(null)。経路の下見に使う */
  onHover?: (stationId: string | null) => void;
}

/**
 * SVG 上の駅1つ。重なりやすい印は半径を変えて同心円に分ける:
 * 駅マーク(+物件の所有状況の玉) → 目的地(朱の輪と旗)・保有物件を見ているプレイヤーの輪 → 移動候補・選択中(青の輪)。
 * 駒は駅とは別の層(PieceLayer)で駅マークの上に描く。
 * 移動先の選択中は候補以外を薄くし、操作対象から外す(誤選択の防止)。
 */
export function StationView({
  station,
  markScale,
  label,
  fontSize,
  choosing,
  isCandidate,
  isSelected,
  isDestination,
  category,
  owners,
  ownerHighlightId = null,
  description,
  onSelect,
  onFocusCandidate,
  onHover,
}: StationViewProps) {
  const { x, y } = station.position;
  const kind = markerKind(station);
  const radius = markerRadius(station);
  const muted = choosing && !isCandidate;
  const ownedByHighlight = ownerHighlightId
    ? (owners ?? []).filter((o) => o === ownerHighlightId).length
    : 0;
  const interactive = choosing && isCandidate && onSelect !== undefined;
  const classes = [
    'station',
    `station--${kind}`,
    isCandidate && 'station--candidate',
    isSelected && 'station--selected',
    muted && 'station--muted',
  ]
    .filter(Boolean)
    .join(' ');

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect?.(station.id);
    }
  };

  return (
    <g
      className={classes}
      transform={`translate(${x} ${y})`}
      data-station-id={station.id}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? isSelected : undefined}
      aria-label={interactive ? `移動候補 ${station.name}(${description})` : undefined}
      onKeyDown={interactive ? handleKeyDown : undefined}
      onFocus={interactive ? (event) => onFocusCandidate?.(station.id, event) : undefined}
      onPointerEnter={interactive && onHover ? () => onHover(station.id) : undefined}
      onPointerLeave={interactive && onHover ? () => onHover(null) : undefined}
    >
      <title>{`${station.name}(${description})`}</title>
      <g transform={markScale === 1 ? undefined : `scale(${markScale})`}>
        <g className="station-marks">
          {isCandidate && (
            <>
              <circle r={radius + 13} className="station-halo" />
              <circle r={radius + 9} className="station-candidate-ring" />
              {isSelected && <circle r={radius + 18} className="station-selected-outer" />}
            </>
          )}
          {isSelected && !isCandidate && <circle r={radius + 9} className="station-inspect-ring" />}
          {ownedByHighlight > 0 && (
            <circle
              r={radius + 5}
              className={`station-owner-ring ${ownedByHighlight < (owners?.length ?? 0) ? 'is-partial' : ''}`}
              style={{ stroke: playerColor(ownerHighlightId!) }}
            />
          )}
          <StationMark
            kind={kind}
            hasProperties={station.propertyIds.length > 0}
            category={category}
          />
          {owners && owners.length > 0 && <OwnershipPips kind={kind} owners={owners} />}
        </g>
        {isDestination && (
          <g className="station-destination">
            <circle r={radius + 4.5} className="station-destination-ring" />
            <line x1={radius * 0.7} y1={-radius * 0.7} x2={radius * 0.7} y2={-radius * 0.7 - 24} />
            <path
              d={`M${radius * 0.7} ${-radius * 0.7 - 24} q 9 -3 18 1.5 v 10 q -9 -4.5 -18 -1.5 z`}
              className="station-destination-cloth"
            />
          </g>
        )}
      </g>
      {label && (
        <text
          x={label.x - x}
          y={label.y - y}
          textAnchor={label.anchor}
          className="station-name"
          style={{ fontSize }}
        >
          {station.name}
        </text>
      )}
    </g>
  );
}
