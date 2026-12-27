import { useId, useMemo } from 'react';
import type { GameScenario } from '../game/types';
import { getScenarioAppearance } from './scenery';
import { mapBounds } from './scenery/geometry';
import { STATION_TYPE_STYLES } from './constants';
import { buildRouteModel } from './map/routeModel';

/** シナリオのマップ全体の縮小図(セットアップ画面のシナリオ選択)。ゲームと同じデータ・背景から描く */
export function MapThumbnail({ scenario }: { scenario: GameScenario }) {
  const idPrefix = 'thumb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const { map } = scenario;
  const { width, height } = mapBounds(map);
  const appearance = getScenarioAppearance(scenario.id);
  const { Scenery } = appearance;
  const model = useMemo(
    () => buildRouteModel(map, scenario.geography, appearance.lineStyles),
    [map, scenario.geography, appearance],
  );
  const colorOf = new Map(model.lines.map((l) => [l.id, l.color]));
  const stationById = new Map(map.stations.map((s) => [s.id, s]));
  const stroke = width / 170;
  const radius = width / 120;
  const start = stationById.get(scenario.startStationId);

  return (
    <svg
      className="map-thumbnail"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <Scenery map={map} width={width} height={height} idPrefix={idPrefix} />
      <g strokeWidth={stroke} strokeLinecap="round">
        {model.segments.map((s) => (
          <line
            key={s.key}
            x1={s.from.x}
            y1={s.from.y}
            x2={s.to.x}
            y2={s.to.y}
            stroke={colorOf.get(s.lineId)}
          />
        ))}
      </g>
      <g stroke="#4a5677" strokeWidth={stroke} strokeLinecap="round">
        {[...model.plainEdges, ...model.walkEdges].map((edge) => {
          const from = stationById.get(edge.fromStationId);
          const to = stationById.get(edge.toStationId);
          if (!from || !to) return null;
          return (
            <line
              key={edge.id}
              x1={from.position.x}
              y1={from.position.y}
              x2={to.position.x}
              y2={to.position.y}
            />
          );
        })}
      </g>
      <g stroke="#22305a" strokeWidth={stroke * 0.6}>
        {map.stations.map((s) => (
          <circle
            key={s.id}
            cx={s.position.x}
            cy={s.position.y}
            r={radius}
            fill={s.stationType === 'normal' ? '#fffaf0' : STATION_TYPE_STYLES[s.stationType].color}
          />
        ))}
      </g>
      {start && (
        <circle
          cx={start.position.x}
          cy={start.position.y}
          r={radius * 2.2}
          fill="none"
          stroke="#e0a106"
          strokeWidth={stroke * 1.2}
        />
      )}
    </svg>
  );
}
