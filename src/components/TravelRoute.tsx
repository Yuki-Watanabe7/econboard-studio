import type { CSSProperties } from 'react';
import type { Station, StationId } from '../game/types';
import { markerRadius } from './map/markers';
import type { Point } from './scenery/geometry';
import { splitPath } from './turn/travel';

/**
 * 盤面に描く移動の経路(出発駅 → 到着駅)。移動先の候補を指す・選ぶと下見として全体を、
 * 移動の演出の最中は通ってきた部分を薄く・これから進む部分を濃く描く。
 * 経路は rules/movement.ts の findMovePaths が移動ルールどおりに復元したもので、駅マス単位で1歩ずつ進む
 * (統合した駅マスの中の乗換は歩数に数えないため描かない)。
 */

function toPoints(points: Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

/** 向きを示す矢印を置く区間の最短の長さ(地図座標、駅マークの倍率を掛ける前) */
const CHEVRON_MIN_LENGTH = 30;

interface TravelRouteLineProps {
  /** 経路の駅の位置(出発駅から到着駅まで) */
  points: Point[];
  /** 移動するプレイヤーの色 */
  color: string;
  markScale: number;
  /** 移動の演出の進み具合(0〜歩数)。null なら下見(まだ移動していない) */
  progress: number | null;
  /** 候補を指しているだけの下見(選んだ候補の経路より控えめに描く) */
  tentative?: boolean;
}

/** 経路の線(駅マークより下の層)。流れる点線と矢印で進む向きを示す */
export function TravelRouteLine({
  points,
  color,
  markScale,
  progress,
  tentative = false,
}: TravelRouteLineProps) {
  if (points.length < 2) return null;
  const { passed, ahead } =
    progress === null ? { passed: [], ahead: points } : splitPath(points, progress);
  const chevrons: { key: number; x: number; y: number; angle: number }[] = [];
  // 移動中は駒のいる区間に矢印を置かない(駒と重なるうえ、位置が毎回変わるため)
  for (let i = progress === null ? 1 : 2; i < ahead.length; i += 1) {
    const a = ahead[i - 1];
    const b = ahead[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) < CHEVRON_MIN_LENGTH * markScale) continue;
    chevrons.push({
      key: ahead.length - i,
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    });
  }
  const classes = [
    'travel-route',
    tentative && 'travel-route--tentative',
    progress !== null && 'travel-route--moving',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <g className={classes} style={{ '--travel-color': color } as CSSProperties} aria-hidden="true">
      {passed.length > 1 && <polyline points={toPoints(passed)} className="travel-route-passed" />}
      {ahead.length > 1 && (
        <>
          <polyline points={toPoints(ahead)} className="travel-route-casing" />
          <polyline points={toPoints(ahead)} className="travel-route-line" />
          <polyline points={toPoints(ahead)} className="travel-route-flow" />
        </>
      )}
      {chevrons.map((c) => (
        <path
          key={c.key}
          className="travel-route-chevron"
          d="M-3.5 -4.5L1.5 0L-3.5 4.5"
          transform={`translate(${c.x} ${c.y}) rotate(${c.angle}) scale(${markScale})`}
        />
      ))}
    </g>
  );
}

interface TravelRouteStopsProps {
  /** 経路の駅(出発駅から到着駅まで。同じ駅を2度通る経路では同じ駅が2度並ぶ) */
  stations: Station[];
  color: string;
  markScale: number;
  progress: number | null;
}

/**
 * 経路の各駅に「何歩目か」を示す札(駅マークより上の層)。到着駅には歩数(= 出目)を「n駅」と出す。
 * 同じ駅を2度通る経路(折り返し・一周)では、その駅の札に歩数を並べる(例: 2・6)。
 * 移動中は通り過ぎた駅の札を薄くする。
 */
export function TravelRouteStops({ stations, color, markScale, progress }: TravelRouteStopsProps) {
  const steps = stations.length - 1;
  if (steps < 1) return null;
  const groups = new Map<StationId, { station: Station; indices: number[] }>();
  stations.forEach((station, i) => {
    if (i === 0) return;
    const group = groups.get(station.id);
    if (group) group.indices.push(i);
    else groups.set(station.id, { station, indices: [i] });
  });
  return (
    <g
      className="travel-stops"
      style={{ '--travel-color': color } as CSSProperties}
      aria-hidden="true"
    >
      {[...groups.values()].map(({ station, indices }) => {
        const goal = indices.includes(steps);
        const passed = !goal && progress !== null && indices.every((i) => i <= progress + 1e-6);
        const label = indices.join('・') + (goal ? '駅' : '');
        const height = goal ? 16 : 13;
        const width = Math.max(height, 7 + label.length * (goal ? 7 : 6.2));
        const r = markerRadius(station);
        const classes = ['travel-stop', goal && 'travel-stop--goal', passed && 'is-passed']
          .filter(Boolean)
          .join(' ');
        return (
          <g
            key={station.id}
            className={classes}
            data-station-id={station.id}
            transform={`translate(${station.position.x} ${station.position.y}) scale(${markScale})`}
          >
            <g transform={`translate(${-(r + 3)} ${r + 3})`}>
              <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 2} />
              <text y={height * 0.3} textAnchor="middle">
                {label}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** 駒が到着駅に着いたときに一度だけ広がる輪 */
export function ArrivalFlash({
  at,
  color,
  markScale,
}: {
  at: Point;
  color: string;
  markScale: number;
}) {
  return (
    <g
      className="arrival-flash"
      transform={`translate(${at.x} ${at.y}) scale(${markScale})`}
      style={{ '--travel-color': color } as CSSProperties}
      aria-hidden="true"
    >
      <circle r={16} className="arrival-flash-ring" />
    </g>
  );
}
