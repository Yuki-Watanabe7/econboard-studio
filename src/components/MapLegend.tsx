import { useState } from 'react';
import type { ScenarioGeography } from '../game/schema';
import { STATION_TYPE_STYLES } from './constants';
import { Icon } from './Icon';

/** 盤面が狭くなりやすい画面では、凡例を閉じた状態から始める */
function prefersCollapsedLegend(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(max-width: 1100px), (max-height: 760px)').matches;
}

/** 盤面右下の凡例(開閉式)と地理データの出典。出典は凡例を閉じても常に開ける位置に置く */
export function MapLegend({ credits }: { credits?: ScenarioGeography['credits'] }) {
  const [open, setOpen] = useState(() => !prefersCollapsedLegend());
  return (
    <div className="map-legend">
      {open && (
        <ul className="map-legend-list" aria-label="凡例">
          {Object.entries(STATION_TYPE_STYLES).map(([type, style]) => (
            <li key={type} title={style.description}>
              <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
                <circle cx={10} cy={10} r={8} fill={style.color} className="legend-disc" />
                <text x={10} y={13.5} textAnchor="middle" className="legend-glyph">
                  {style.glyph}
                </text>
              </svg>
              {style.label}
            </li>
          ))}
          <li title="到着すると報酬">
            <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
              <circle cx={8} cy={12} r={6} className="legend-disc legend-disc--plain" />
              <circle cx={8} cy={12} r={7.5} className="legend-destination" />
              <path
                d="M14 13V2.5 q 3 -1 5.5 0.5 v 4 q -2.5 -1.5 -5.5 -0.5"
                className="legend-flag"
              />
            </svg>
            目的地
          </li>
          <li title="サイコロの出目で移動できる駅">
            <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
              <circle cx={10} cy={10} r={9} className="legend-halo" />
              <circle cx={10} cy={10} r={5.5} className="legend-disc legend-disc--plain" />
            </svg>
            移動候補
          </li>
        </ul>
      )}
      <div className="map-legend-footer">
        <button
          type="button"
          className="map-tool map-tool--small"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="layers" size={16} />
          {open ? '凡例を閉じる' : '凡例'}
        </button>
        {credits && credits.length > 0 && (
          <details className="map-credits">
            <summary>地理データの出典</summary>
            <div className="map-credits-body">
              {credits.map((c) => (
                <a key={c.url} href={c.url} target="_blank" rel="noreferrer">
                  {c.label}
                </a>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
