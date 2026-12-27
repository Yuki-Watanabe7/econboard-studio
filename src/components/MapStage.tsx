import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { GameMap, GameScenario, Player, StationId } from '../game/types';
import { getScenarioAppearance } from './scenery';
import { mapBounds } from './scenery/geometry';
import { STATION_TYPE_STYLES, playerColor } from './constants';
import { Icon } from './Icon';
import { MapLegend } from './MapLegend';
import { StationView } from './StationView';

/** これより大きいマップは原寸でスクロール表示し、小さいマップは画面に合わせて拡大する */
const FIT_LIMIT = { width: 1400, height: 1000 };

export interface FocusRequest {
  stationId: StationId;
  /** 同じ駅を続けて指定しても移動させるための連番 */
  nonce: number;
}

interface MapStageProps {
  map: GameMap;
  scenarioId: string;
  geography?: GameScenario['geography'];
  /** 盤面に表示するプレイヤー(破産者を除く) */
  players: Player[];
  currentPlayerId: string;
  reachableStationIds: StationId[];
  destinationStationId: StationId;
  /** ヘッダー等から「この駅を表示」を頼むとき */
  focusRequest?: FocusRequest | null;
  onStationClick: (stationId: StationId) => void;
}

/**
 * 盤面(背景イラスト + 路線 + 駅 + 駒)と、その上に重ねる地図操作・駅情報・凡例。
 * シナリオ固有なのは背景イラストだけで、操作部品は全シナリオ共通。
 */
export function MapStage({
  map,
  scenarioId,
  geography,
  players,
  currentPlayerId,
  reachableStationIds,
  destinationStationId,
  focusRequest,
  onStationClick,
}: MapStageProps) {
  const idPrefix = 'map' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const { Scenery } = getScenarioAppearance(scenarioId);
  const { width, height } = mapBounds(map);
  const fit = width <= FIT_LIMIT.width && height <= FIT_LIMIT.height;
  const stationById = new Map(map.stations.map((s) => [s.id, s]));
  const currentPlayer = players.find((p) => p.id === currentPlayerId);
  const currentStationId = currentPlayer?.currentStationId ?? map.stations[0].id;

  const viewport = useRef<HTMLDivElement>(null);
  const hasCentered = useRef(false);
  const [selectedId, setSelectedId] = useState(currentStationId);
  const center = useCallback(
    (id: StationId) => {
      setSelectedId(id);
      const frame = viewport.current;
      const position = map.stations.find((s) => s.id === id)?.position;
      if (!frame || !position) return;
      frame.scrollTo({
        left: position.x - frame.clientWidth / 2,
        top: position.y - frame.clientHeight / 2,
        behavior: hasCentered.current ? 'smooth' : 'auto',
      });
      hasCentered.current = true;
    },
    [map.stations],
  );

  useEffect(() => center(currentStationId), [center, currentStationId]);
  useEffect(() => {
    if (focusRequest) center(focusRequest.stationId);
  }, [center, focusRequest]);

  const drawing = (
    <>
      <Scenery map={map} width={width} height={height} idPrefix={idPrefix} />
      <g className="route-edges">
        {map.edges.map((edge) => {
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
              className="route-edge-casing"
            />
          );
        })}
        {map.edges.map((edge) => {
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
              className="route-edge"
            />
          );
        })}
      </g>
      {map.stations.map((station) => (
        <StationView
          key={station.id}
          station={station}
          playersHere={players.filter((p) => p.currentStationId === station.id)}
          isReachable={reachableStationIds.includes(station.id)}
          isCurrentPlayerHere={currentPlayer?.currentStationId === station.id}
          currentPlayerColor={playerColor(currentPlayerId)}
          isDestination={destinationStationId === station.id}
          onClick={onStationClick}
        />
      ))}
    </>
  );

  return (
    <section className={`map-stage map-stage--${fit ? 'fit' : 'scroll'}`} aria-label={map.name}>
      {fit ? (
        <svg
          className="map-canvas"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-label={map.name + ' 路線図'}
        >
          {drawing}
        </svg>
      ) : (
        <div
          ref={viewport}
          className="map-viewport"
          tabIndex={0}
          aria-label="スクロールできる路線図"
        >
          <svg
            className="map-canvas"
            width={width}
            height={height}
            aria-label={map.name + ' 路線図'}
          >
            {drawing}
          </svg>
        </div>
      )}
      {!fit && (
        <MapToolbar
          map={map}
          selectedId={selectedId}
          reachableStationIds={reachableStationIds}
          onCurrent={() => center(currentStationId)}
          onDestination={() => center(destinationStationId)}
          onSelect={center}
        />
      )}
      {!fit && <StationInfo map={map} geography={geography} stationId={selectedId} />}
      <MapLegend credits={geography?.credits} />
    </section>
  );
}

interface MapToolbarProps {
  map: GameMap;
  selectedId: StationId;
  reachableStationIds: StationId[];
  onCurrent: () => void;
  onDestination: () => void;
  onSelect: (stationId: StationId) => void;
}

/** 大きなマップの表示位置を動かす操作(原寸表示のときだけ出す) */
function MapToolbar({
  map,
  selectedId,
  reachableStationIds,
  onCurrent,
  onDestination,
  onSelect,
}: MapToolbarProps) {
  const sorted = [...map.stations].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  const reachable = sorted.filter((s) => reachableStationIds.includes(s.id));
  return (
    <div className="map-toolbar" role="toolbar" aria-label="地図の表示">
      <button type="button" className="map-tool" onClick={onCurrent}>
        <Icon name="locate" />
        現在地
      </button>
      <button type="button" className="map-tool" onClick={onDestination}>
        <Icon name="flag" />
        目的地
      </button>
      <label className="map-tool map-tool--select">
        <Icon name="search" />
        <span className="visually-hidden">駅を表示</span>
        <select value={selectedId} onChange={(e) => onSelect(e.target.value)}>
          {sorted.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {reachable.length > 0 && (
        <label className="map-tool map-tool--select map-tool--accent">
          <Icon name="train" />
          <span className="visually-hidden">移動候補</span>
          <select value="" onChange={(e) => onSelect(e.target.value)}>
            <option value="" disabled>
              移動候補 {reachable.length}駅
            </option>
            {reachable.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** 表示中の駅の情報(地域・マス種別・構成する実在駅) */
function StationInfo({
  map,
  geography,
  stationId,
}: {
  map: GameMap;
  geography?: GameScenario['geography'];
  stationId: StationId;
}) {
  const station = map.stations.find((s) => s.id === stationId);
  if (!station) return null;
  const region = map.regions.find((r) => r.id === station.regionId);
  const typeStyle =
    station.stationType === 'normal' ? null : STATION_TYPE_STYLES[station.stationType];
  const sites = geography?.stations.filter((s) => s.gameStationId === station.id) ?? [];
  return (
    <div className="station-info" aria-live="polite">
      <div className="station-info-head">
        <Icon name="pin" />
        <strong>{station.name}</strong>
        <span className="station-info-region">{region?.name ?? station.regionId}</span>
      </div>
      <div className="station-info-tags">
        {typeStyle && (
          <span className="chip" style={{ borderColor: typeStyle.color, color: typeStyle.color }}>
            {typeStyle.glyph} {typeStyle.label}
          </span>
        )}
        {station.propertyIds.length > 0 && (
          <span className="chip">
            <Icon name="building" size={14} />
            物件 {station.propertyIds.length}件
          </span>
        )}
      </div>
      {sites.length > 0 && (
        <div className="station-info-sites">
          {sites.map((s) => {
            const numbers = new Set(
              geography!.lineSections.flatMap((l) =>
                l.stops.filter((p) => p.stationId === s.id).map((p) => p.stationNumber),
              ),
            );
            return (
              <span key={s.id}>
                {s.name} <span className="station-numbers">{Array.from(numbers).join('・')}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
