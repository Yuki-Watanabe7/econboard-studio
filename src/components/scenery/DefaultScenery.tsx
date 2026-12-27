import { LandBase, RegionLabels, RegionZones, type SceneryProps } from './common';

const ZONE_COLORS = ['#7d95c9', '#5fb3aa', '#c79a62', '#a98bd0', '#d98a8a', '#88b46e'];

/**
 * 外観を個別に用意していないシナリオの盤面背景。データ(地域と駅)だけから描けるものに限る:
 * 街区の地紋、地域ごとの街の広がり、地域名の透かし。
 */
export function DefaultScenery({ map, width, height, idPrefix }: SceneryProps) {
  return (
    <g className="scenery scenery--default">
      <LandBase width={width} height={height} idPrefix={idPrefix} />
      <RegionZones map={map} colors={(_, index) => ZONE_COLORS[index % ZONE_COLORS.length]} />
      <RegionLabels map={map} width={width} />
    </g>
  );
}
