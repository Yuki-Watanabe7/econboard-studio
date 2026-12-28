import type { ReactNode } from 'react';
import type { GameMap, StationId } from '../game/types';
import { STATION_TYPE_STYLES } from './constants';
import { Icon } from './Icon';
import { markerKind } from './map/markers';
import type { RouteModel } from './map/routeModel';
import { LineBadge } from './RouteLayer';
import { StationMarkIcon } from './StationMark';

interface StationInfoCardProps {
  map: GameMap;
  model: RouteModel;
  stationId: StationId;
  /** 物件駅の業種(駅マークの絵柄)。盤面と同じ印を出すために使う */
  category?: string;
  isDestination: boolean;
  /** 移動先を選んでいる最中なら、候補かどうかを示す */
  candidate?: boolean;
  onClose: () => void;
  /** 路線の下に添える内容(ゲーム画面では、この駅の物件と所有者の一覧) */
  children?: ReactNode;
}

/**
 * 盤面左下の駅情報: 種別・地域・物件数、通る路線、物件と所有者(children)、統合マスを構成する実在駅と駅番号。
 * 移動先の候補どうしの比較は「移動先」パネル、購入は「物件」パネルが受け持つ。
 */
export function StationInfoCard({
  map,
  model,
  stationId,
  category,
  isDestination,
  candidate,
  onClose,
  children,
}: StationInfoCardProps) {
  const station = map.stations.find((s) => s.id === stationId);
  if (!station) return null;
  const region = map.regions.find((r) => r.id === station.regionId);
  const typeStyle =
    station.stationType === 'normal' ? null : STATION_TYPE_STYLES[station.stationType];
  const lineById = new Map(model.lines.map((l) => [l.id, l]));
  const lines = (model.linesByStation.get(station.id) ?? []).map((id) => lineById.get(id)!);
  const members = model.membersByStation.get(station.id) ?? [];

  return (
    <div className="station-info" aria-live="polite" aria-label={`${station.name} の駅情報`}>
      <div className="station-info-head">
        <StationMarkIcon kind={markerKind(station)} category={category} size={22} />
        <strong>{station.name}</strong>
        <span className="station-info-region">{region?.name ?? station.regionId}</span>
        <button
          type="button"
          className="icon-button icon-button--small"
          onClick={onClose}
          aria-label="駅情報を閉じる"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="station-info-tags">
        {candidate !== undefined &&
          (candidate ? (
            <span className="candidate-tag">移動候補</span>
          ) : (
            <span className="chip chip--muted">候補外</span>
          ))}
        {isDestination && (
          <span className="chip chip--destination">
            <Icon name="flag" size={14} />
            目的地
          </span>
        )}
        {typeStyle && <span className="chip">{typeStyle.label}</span>}
        <span className="chip">
          <Icon name="building" size={14} />
          {station.propertyIds.length > 0 ? `物件 ${station.propertyIds.length}件` : '物件なし'}
        </span>
      </div>
      {lines.length > 0 && (
        <div className="station-info-lines" aria-label="通る路線">
          {lines.map((line) => (
            <span key={line.id} className="station-info-line">
              <LineBadge line={line} />
              {line.name}
            </span>
          ))}
        </div>
      )}
      {children}
      {members.length > 1 && <div className="station-info-caption">この駅マスにまとめた駅</div>}
      {members.length > 0 && (
        <ul className="station-info-sites">
          {members.map((member) => (
            <li key={member.id}>
              <span>{member.name}</span>
              {member.numbers.map((n) => {
                const line = lineById.get(n.lineId);
                return line ? <LineBadge key={n.number} line={line} number={n.number} /> : null;
              })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
