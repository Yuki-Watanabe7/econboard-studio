import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { GameMap, StationId } from '../game/types';
import { Icon } from './Icon';
import { markerKind } from './map/markers';
import { searchStations, type SearchEntry } from './map/search';
import { StationMarkIcon } from './StationMark';

interface StationSearchProps {
  map: GameMap;
  index: SearchEntry[];
  /** 移動先を選んでいる最中なら候補の駅に印を付ける */
  candidateIds: StationId[];
  onPick: (stationId: StationId) => void;
  /** 物件駅の業種(駅マークの絵柄)。盤面と同じ印を出すために使う */
  categoryOf?: (stationId: StationId) => string | undefined;
}

/**
 * 駅名・構成駅名・駅番号で探して、その駅へ地図を動かす検索欄(コンボボックス)。
 * ↑↓で候補を選び Enter で決定、Esc で閉じる。
 */
export function StationSearch({
  map,
  index,
  candidateIds,
  onPick,
  categoryOf,
}: StationSearchProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const hits = useMemo(() => searchStations(index, query), [index, query]);
  const stationById = useMemo(() => new Map(map.stations.map((s) => [s.id, s])), [map]);
  const showList = open && query.trim() !== '';

  const pick = (stationId: StationId) => {
    onPick(stationId);
    setQuery('');
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (hits.length === 0) return;
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + hits.length) % hits.length);
    } else if (event.key === 'Enter') {
      const hit = hits[Math.min(active, hits.length - 1)];
      if (hit) {
        event.preventDefault();
        pick(hit.entry.id);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="station-search">
      <label className="map-tool map-tool--search">
        <Icon name="search" size={16} />
        <span className="visually-hidden">駅を表示</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
          placeholder="駅名・駅番号で探す"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
      </label>
      {showList && (
        <ul id={listId} role="listbox" className="station-search-list" aria-label="検索結果">
          {hits.length === 0 && <li className="station-search-empty">見つかりません</li>}
          {hits.map((hit, i) => {
            const station = stationById.get(hit.entry.id);
            const candidate = candidateIds.includes(hit.entry.id);
            return (
              <li
                key={hit.entry.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'is-active' : undefined}
                // blur より先に決定する(クリックで検索欄のフォーカスが外れて一覧が閉じるため)
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(hit.entry.id);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {station && (
                  <StationMarkIcon
                    kind={markerKind(station)}
                    category={categoryOf?.(station.id)}
                    size={18}
                  />
                )}
                <span className="station-search-name">{hit.entry.name}</span>
                {hit.matched && <span className="station-search-alias">{hit.matched}</span>}
                {candidate && <span className="candidate-tag">候補</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
