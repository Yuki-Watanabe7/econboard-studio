import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameMap, GameScenario } from '../game/types';

interface Props {
  map: GameMap;
  geography: NonNullable<GameScenario['geography']>;
  currentId: string;
  destinationId: string;
  reachable: string[];
  children: ReactNode;
}

/** 大きな路線図を駅名が読める原寸で表示し、手番・目的地・任意の駅に移動する。 */
export function GeographicMap({
  map,
  geography,
  currentId,
  destinationId,
  reachable,
  children,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(currentId);
  const selectedStation = map.stations.find((s) => s.id === selected)!;
  const width = Math.max(...map.stations.map((s) => s.position.x)) + 85;
  const height = Math.max(...map.stations.map((s) => s.position.y)) + 65;
  const sites = geography.stations.filter((s) => s.gameStationId === selected);
  const center = useCallback(
    (id: string) => {
      const frame = viewport.current;
      const position = map.stations.find((s) => s.id === id)?.position;
      if (!frame || !position) return;
      frame.scrollTo(position.x - frame.clientWidth / 2, position.y - frame.clientHeight / 2);
      setSelected(id);
    },
    [map.stations],
  );

  useEffect(() => center(currentId), [center, currentId]);
  const sortedStations = [...map.stations].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  return (
    <section className="geographic-map panel" aria-label={map.name}>
      <div className="map-navigation">
        <strong>{map.name}</strong>
        <button type="button" onClick={() => center(currentId)}>
          現在地を表示
        </button>
        <button type="button" onClick={() => center(destinationId)}>
          ⚑ 目的地を表示
        </button>
        <label>
          駅を表示{' '}
          <select value={selected} onChange={(e) => center(e.target.value)}>
            {sortedStations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {reachable.length > 0 && (
          <label>
            移動候補{' '}
            <select value="" onChange={(e) => center(e.target.value)}>
              <option value="" disabled>
                {reachable.length}駅から表示
              </option>
              {sortedStations
                .filter((s) => reachable.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      <div ref={viewport} className="map-viewport" tabIndex={0} aria-label="スクロールできる路線図">
        <svg width={width} height={height} aria-label={map.name + ' 路線図'}>
          {children}
        </svg>
      </div>
      <div className="map-station-detail" aria-live="polite">
        <strong>{selectedStation.name}</strong>（{selectedStation.regionId}）
        {sites.map((s) => {
          const numbers = new Set(
            geography.lineSections.flatMap((l) =>
              l.stops.filter((p) => p.stationId === s.id).map((p) => p.stationNumber),
            ),
          );
          return (
            <span key={s.id}>
              {s.name} {Array.from(numbers).join('・')}
            </span>
          );
        })}
      </div>
      <small>
        光る駅を選ぶと移動します。⚑ 目的地 ／ ! 経済 ／ G 所持金 ／ ? アイテム ／ S ショップ
      </small>
      {geography.credits && (
        <details>
          <summary>地理データの出典</summary>
          {geography.credits.map((c) => (
            <a key={c.url} href={c.url} target="_blank" rel="noreferrer">
              {c.label}
            </a>
          ))}
        </details>
      )}
    </section>
  );
}
