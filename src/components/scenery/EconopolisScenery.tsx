import { REGION_COLORS } from '../constants';
import { LandBase, RegionLabels, RegionZones, type SceneryProps } from './common';
import { blobPath, smoothPath } from './geometry';

/** 架空都市エコノポリスの地形(駅名に合わせた独自の想像図): 南の湾、北東の丘陵、リバーサイドを流れる川 */
const COAST = [
  { x: -800, y: 455 },
  { x: 40, y: 470 },
  { x: 100, y: 522 },
  { x: 200, y: 532 },
  { x: 330, y: 508 },
  { x: 450, y: 522 },
  { x: 580, y: 502 },
  { x: 690, y: 494 },
  { x: 800, y: 474 },
  { x: 1100, y: 470 },
  { x: 1600, y: 470 },
  // 曲線の膨らみが画面に出ないよう、遠く離れた角で閉じる
  { x: 2400, y: 470 },
  { x: 2400, y: 1600 },
  { x: -800, y: 1600 },
];
const RIVER = [
  { x: 980, y: 90 },
  { x: 830, y: 230 },
  { x: 700, y: 300 },
  { x: 620, y: 345 },
  { x: 585, y: 385 },
  { x: 540, y: 440 },
  { x: 488, y: 530 },
];
const HILL_CENTER = { x: 720, y: 30 };

export function EconopolisScenery({ map, width, height, idPrefix }: SceneryProps) {
  return (
    <g className="scenery scenery--econopolis">
      <LandBase width={width} height={height} idPrefix={idPrefix} />
      <g aria-hidden="true">
        {[200, 150, 105, 64].map((r, i) => (
          <path
            key={r}
            d={blobPath(HILL_CENTER, r * 1.5, r, `hill-${r}`, 0.08)}
            className={i === 0 ? 'scenery-hill' : 'scenery-contour'}
          />
        ))}
        <RegionZones
          map={map}
          colors={(regionId, index) => REGION_COLORS[regionId] ?? FALLBACK_ZONE_COLORS[index % 3]}
        />
        <path d={smoothPath(COAST) + ' Z'} className="scenery-water-edge" />
        <path d={smoothPath(RIVER)} className="scenery-river-edge" strokeWidth={21} />
        <path d={smoothPath(COAST) + ' Z'} className="scenery-water" />
        <path d={smoothPath(RIVER)} className="scenery-river" strokeWidth={16} />
      </g>
      <RegionLabels map={map} width={width} />
    </g>
  );
}

const FALLBACK_ZONE_COLORS = ['#7d95c9', '#5fb3aa', '#c79a62'];
