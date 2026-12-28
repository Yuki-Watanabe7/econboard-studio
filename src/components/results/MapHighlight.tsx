import type { Station } from '../../game/types';
import { markerRadius } from '../map/markers';
import type { FeedHighlight } from './feed';

/** 光の筋の向き(度) */
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * 結果の帯が目的地の行を見せている間の、盤面の駅の強調(SVG。駅より手前・駒より奥に置く)。
 * - goal: 到着した目的地。金の輪と光の筋を広げ、「目的地到着」の札を添える
 * - next: 次の目的地。朱色の輪を2回広げ、「次の目的地」の札を添える
 * 演出なし・視差効果を減らす設定では輪を広げず、止まった輪と札だけを見せる(CSS)。
 */
export function MapHighlight({
  highlight,
  station,
  markScale,
}: {
  highlight: FeedHighlight;
  station: Station;
  markScale: number;
}) {
  const r = markerRadius(station) + 6;
  const goal = highlight.tone === 'goal';
  const label = goal ? '目的地到着' : '次の目的地';
  const width = 12 + label.length * 10;
  return (
    <g
      className={`map-highlight map-highlight--${highlight.tone}`}
      data-station-id={station.id}
      transform={`translate(${station.position.x} ${station.position.y}) scale(${markScale})`}
      aria-hidden="true"
    >
      <circle r={r + 10} className="map-highlight-pulse" />
      <circle r={r} className="map-highlight-ring" />
      {goal && (
        <g className="map-highlight-rays">
          {RAYS.map((deg) => (
            <line
              key={deg}
              x1={0}
              y1={-(r + 5)}
              x2={0}
              y2={-(r + 13)}
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
      )}
      <g className="map-highlight-tag" transform={`translate(0 ${r + 16})`}>
        <rect x={-width / 2} y={-9} width={width} height={18} rx={9} />
        <text y={4} textAnchor="middle">
          {label}
        </text>
      </g>
    </g>
  );
}
