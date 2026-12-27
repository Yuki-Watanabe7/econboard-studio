import { LandBase, RegionLabels, type SceneryProps } from './common';
import { blobPath, resolveAnchor, resolveAnchors, smoothPath } from './geometry';
import {
  ARAKAWA_RIVER,
  EDOGAWA_RIVER,
  SUMIDA_RIVER,
  TOKYO_BAY_COAST,
  TOKYO_GREEN_SPACES,
  TOKYO_PONDS,
} from './tokyoLayout';

/**
 * 東京地下鉄シナリオの盤面背景: 街区の地紋に、東京湾・隅田川・荒川・江戸川と皇居・公園の緑、
 * 区名の透かしを重ねる。いずれも駅・路線・駒より目立たない淡い色で描く。
 */
export function TokyoScenery({ map, width, height, idPrefix }: SceneryProps) {
  const waves = `${idPrefix}-waves`;
  const rivers = [
    { key: 'arakawa', points: resolveAnchors(map, ARAKAWA_RIVER), width: 34 },
    { key: 'sumida', points: resolveAnchors(map, SUMIDA_RIVER), width: 24 },
    { key: 'edogawa', points: resolveAnchors(map, EDOGAWA_RIVER), width: 26 },
  ];
  const coast = resolveAnchors(map, TOKYO_BAY_COAST);

  return (
    <g className="scenery scenery--tokyo">
      <LandBase width={width} height={height} idPrefix={idPrefix} />
      <g aria-hidden="true">
        <defs>
          <pattern id={waves} width={64} height={28} patternUnits="userSpaceOnUse">
            <path d="M4 18 q 8 -7 16 0 t 16 0" className="scenery-wave" />
          </pattern>
        </defs>
        {/* 海と川は縁取り(濃)→ 水面(淡)の順に重ね、合流部の継ぎ目を消す */}
        <path d={smoothPath(coast, false) + ' Z'} className="scenery-water-edge" />
        {rivers.map((r) => (
          <path
            key={r.key}
            d={smoothPath(r.points)}
            className="scenery-river-edge"
            strokeWidth={r.width + 5}
          />
        ))}
        <path d={smoothPath(coast, false) + ' Z'} className="scenery-water" />
        <path d={smoothPath(coast, false) + ' Z'} fill={`url(#${waves})`} />
        {rivers.map((r) => (
          <path
            key={r.key}
            d={smoothPath(r.points)}
            className="scenery-river"
            strokeWidth={r.width}
          />
        ))}
        {TOKYO_GREEN_SPACES.map((g) => {
          const center = resolveAnchor(map, g.center);
          if (!center) return null;
          return (
            <g key={g.name}>
              {g.moat && (
                <path
                  d={blobPath(center, g.rx + 9, g.ry + 9, g.name, 0.06)}
                  className="scenery-moat"
                />
              )}
              <path d={blobPath(center, g.rx, g.ry, g.name, 0.1)} className="scenery-park" />
            </g>
          );
        })}
        {TOKYO_PONDS.map((p, i) => {
          const center = resolveAnchor(map, p.center);
          return center ? (
            <ellipse
              key={i}
              cx={center.x}
              cy={center.y}
              rx={p.rx}
              ry={p.ry}
              className="scenery-pond"
            />
          ) : null;
        })}
      </g>
      <RegionLabels map={map} width={width} />
    </g>
  );
}
