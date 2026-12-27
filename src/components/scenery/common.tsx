import type { GameMap } from '../../game/types';
import { blobPath, regionCentroids, seededRandom } from './geometry';

export interface SceneryProps {
  map: GameMap;
  width: number;
  height: number;
  /** SVG の pattern / gradient の ID を画面内で一意にするための接頭辞 */
  idPrefix: string;
}

/**
 * 陸地と街区の地紋。盤面の外側(拡大表示時の余白)まで同じ地面が続くよう、大きめに塗る。
 * 街区は細かい角丸の四角を少し傾けて並べ、道路網の気配だけを出す。
 */
export function LandBase({ width, height, idPrefix }: Omit<SceneryProps, 'map'>) {
  const blocks = `${idPrefix}-blocks`;
  return (
    <g className="scenery-land" aria-hidden="true">
      <defs>
        <pattern
          id={blocks}
          width={56}
          height={44}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-11)"
        >
          <rect x={3} y={3} width={23} height={17} rx={3} className="scenery-block" />
          <rect x={30} y={3} width={23} height={17} rx={3} className="scenery-block" />
          <rect x={3} y={24} width={50} height={17} rx={3} className="scenery-block" />
        </pattern>
      </defs>
      <rect
        x={-width}
        y={-height}
        width={width * 3}
        height={height * 3}
        className="scenery-ground"
      />
      <rect
        x={-width}
        y={-height}
        width={width * 3}
        height={height * 3}
        fill={`url(#${blocks})`}
        className="scenery-blocks"
      />
    </g>
  );
}

/** 地域名の透かし文字(地域に属する駅の重心に置く)。盤面の情報より目立たないよう薄くする */
export function RegionLabels({ map, width }: Pick<SceneryProps, 'map' | 'width'>) {
  const fontSize = Math.round(Math.min(56, Math.max(22, width / 34)));
  return (
    <g className="scenery-region-labels" aria-hidden="true">
      {regionCentroids(map).map(({ id, name, point }) => (
        <text
          key={id}
          x={point.x}
          y={point.y}
          fontSize={fontSize}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {name}
        </text>
      ))}
    </g>
  );
}

/** 地域ごとの街の広がり。駅の周りを地域色の淡い面で塗り、重なっても濃くならないようグループで透過する */
export function RegionZones({
  map,
  colors,
  radius = 92,
}: {
  map: GameMap;
  colors: (regionId: string, index: number) => string;
  radius?: number;
}) {
  return (
    <g className="scenery-region-zones" aria-hidden="true">
      {map.regions.map((region, index) => (
        <g key={region.id} fill={colors(region.id, index)} opacity={0.22}>
          {map.stations
            .filter((s) => s.regionId === region.id)
            .map((s) => (
              <path
                key={s.id}
                d={blobPath(s.position, radius, radius * 0.85, `${region.id}-${s.id}`, 0.18)}
              />
            ))}
        </g>
      ))}
    </g>
  );
}

export interface SkylineFeatures {
  /** 手前を流れる川と街明かりの映り込み */
  river?: boolean;
  /** 高架を走る列車 */
  viaduct?: boolean;
  /** 奥の丘陵 */
  hills?: boolean;
  /** 港のクレーン */
  harbor?: boolean;
  /** 中央の高層ビル群を高くする */
  highrise?: boolean;
}

interface SkylineProps {
  /** 建物配置を決める文字列。同じ値なら同じ街並みになる */
  seed: string;
  features?: SkylineFeatures;
  className?: string;
}

const SKY_W = 1200;
const SKY_H = 300;
const GROUND = 250;

/**
 * 夕暮れの街並みのシルエット(セットアップ・終了画面の見出し)。
 * 建物は seed から決まる手続き生成で、実在の建造物を写したものではない。
 */
export function Skyline({ seed, features = {}, className }: SkylineProps) {
  const random = seededRandom(seed);
  const id = `sky-${seed.replace(/[^a-z0-9]/gi, '')}`;
  const buildings = (layer: 'far' | 'near') => {
    const items: { x: number; w: number; h: number; windows: [number, number, number][] }[] = [];
    let x = -20;
    while (x < SKY_W + 20) {
      const w = layer === 'far' ? 28 + random() * 46 : 34 + random() * 62;
      const center = 1 - Math.abs(x + w / 2 - SKY_W * 0.52) / (SKY_W * 0.6);
      const boost = features.highrise ? 1 + Math.max(0, center) * 0.9 : 1;
      const h = (layer === 'far' ? 60 + random() * 90 : 34 + random() * 110) * boost;
      const windows: [number, number, number][] = [];
      if (layer === 'near') {
        for (let wy = GROUND - h + 10; wy < GROUND - 12; wy += 13) {
          for (let wx = x + 6; wx < x + w - 8; wx += 11) {
            if (random() < 0.32) windows.push([wx, wy, 0.35 + random() * 0.6]);
          }
        }
      }
      items.push({ x, w, h, windows });
      x += w + (layer === 'far' ? random() * 6 : 2 + random() * 10);
    }
    return items;
  };
  const far = buildings('far');
  const near = buildings('near');
  const tallest = near.reduce((a, b) => (b.h > a.h ? b : a));

  return (
    <svg
      className={`skyline ${className ?? ''}`}
      viewBox={`0 0 ${SKY_W} ${SKY_H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#141c38" />
          <stop offset="0.55" stopColor="#3b3468" />
          <stop offset="0.85" stopColor="#c96e63" />
          <stop offset="1" stopColor="#f3a96a" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0.5" cy="1" r="0.6">
          <stop offset="0" stopColor="#ffd9a0" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${id}-sky)`} />
      <ellipse cx={SKY_W * 0.62} cy={GROUND} rx={420} ry={150} fill={`url(#${id}-glow)`} />
      {Array.from({ length: 26 }, (_, i) => (
        <circle
          key={i}
          cx={random() * SKY_W}
          cy={random() * 120}
          r={random() * 1.3 + 0.4}
          fill="#fff6dc"
          opacity={0.3 + random() * 0.5}
        />
      ))}
      {features.hills && (
        <path
          d={`M0 ${GROUND - 40} C 180 ${GROUND - 120}, 330 ${GROUND - 70}, 470 ${GROUND - 95} S 760 ${GROUND - 150}, 940 ${GROUND - 110} S 1120 ${GROUND - 60}, ${SKY_W} ${GROUND - 90} L ${SKY_W} ${GROUND} L 0 ${GROUND} Z`}
          fill="#4a4f7c"
          opacity={0.75}
        />
      )}
      <g fill="#2c3366" opacity={0.9}>
        {far.map((b, i) => (
          <rect key={i} x={b.x} y={GROUND - b.h - 18} width={b.w} height={b.h + 18} />
        ))}
      </g>
      <g>
        {near.map((b, i) => (
          <g key={i}>
            <rect x={b.x} y={GROUND - b.h} width={b.w} height={b.h} fill="#161d3c" />
            {b.windows.map(([wx, wy, o], j) => (
              <rect key={j} x={wx} y={wy} width={5} height={6} fill="#ffcf73" opacity={o} />
            ))}
          </g>
        ))}
        {/* 最も高い建物の屋上アンテナと航空障害灯 */}
        <line
          x1={tallest.x + tallest.w / 2}
          y1={GROUND - tallest.h}
          x2={tallest.x + tallest.w / 2}
          y2={GROUND - tallest.h - 34}
          stroke="#161d3c"
          strokeWidth={3}
        />
        <circle
          cx={tallest.x + tallest.w / 2}
          cy={GROUND - tallest.h - 35}
          r={3}
          className="skyline-beacon"
        />
      </g>
      {features.harbor && (
        <g stroke="#161d3c" strokeWidth={5} fill="none" strokeLinecap="round">
          <path
            d={`M90 ${GROUND} L90 ${GROUND - 120} L200 ${GROUND - 120} M90 ${GROUND - 90} L150 ${GROUND - 120}`}
          />
          <path
            d={`M210 ${GROUND} L210 ${GROUND - 95} L300 ${GROUND - 95} M210 ${GROUND - 70} L255 ${GROUND - 95}`}
          />
        </g>
      )}
      <rect y={GROUND} width={SKY_W} height={SKY_H - GROUND} fill="#10162e" />
      {features.viaduct && (
        <g>
          <rect y={GROUND - 26} width={SKY_W} height={7} fill="#0d1328" />
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x={i * 80 + 20} y={GROUND - 20} width={9} height={20} fill="#0d1328" />
          ))}
          <g className="skyline-train">
            <rect x={560} y={GROUND - 44} width={260} height={18} rx={7} fill="#e9edf6" />
            <rect x={560} y={GROUND - 33} width={260} height={3} fill="#f0b94a" />
            {Array.from({ length: 12 }, (_, i) => (
              <rect
                key={i}
                x={572 + i * 20.5}
                y={GROUND - 41}
                width={12}
                height={6}
                rx={1.5}
                fill="#ffe2a3"
              />
            ))}
          </g>
        </g>
      )}
      {features.river && (
        <g>
          <rect y={GROUND + 8} width={SKY_W} height={SKY_H - GROUND - 8} fill="#1b2650" />
          {Array.from({ length: 30 }, (_, i) => (
            <rect
              key={i}
              x={random() * SKY_W}
              y={GROUND + 14 + random() * 32}
              width={10 + random() * 40}
              height={2}
              rx={1}
              fill="#ffcf73"
              opacity={0.18 + random() * 0.3}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
