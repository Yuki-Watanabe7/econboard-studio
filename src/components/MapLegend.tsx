import { useState } from 'react';
import type { ScenarioGeography } from '../game/schema';
import { categoryStyle } from './art/categories';
import { PIECE_STYLES } from './art/pieces';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { STATION_TYPE_STYLES } from './constants';
import { Icon } from './Icon';
import type { MarkerKind } from './map/markers';
import type { RouteLine } from './map/routeModel';
import { LineBadge } from './RouteLayer';
import { StationMarkIcon } from './StationMark';

/** 盤面が狭くなりやすい画面では、凡例を閉じた状態から始める */
function prefersCollapsedLegend(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(max-width: 1100px), (max-height: 760px)').matches;
}

const MARKS: { kind: MarkerKind; label: string; description: string }[] = [
  { kind: 'plain', label: '駅', description: '到着しても何も起きない駅' },
  { kind: 'property', label: '物件のある駅', description: '到着した手番に物件を購入できる' },
  ...(['event', 'cashEvent', 'item', 'shop'] as const).map((kind) => ({
    kind,
    label: STATION_TYPE_STYLES[kind].label,
    description: STATION_TYPE_STYLES[kind].description,
  })),
];

interface MapLegendProps {
  categories: readonly string[];
  lines: RouteLine[];
  highlightLineId: string | null;
  onHighlightLine: (lineId: string | null) => void;
  hasWalkTransfers: boolean;
  hasStubs: boolean;
  credits?: ScenarioGeography['credits'];
  /** 移動先を選んでいる最中か。選び始めたら凡例を畳み、候補の駅を隠さないようにする */
  choosing?: boolean;
}

/**
 * 盤面右下の凡例(開閉式)。駅の印と路線を分けて見せ、路線を選ぶとその路線だけを強調する。
 * 地理データの出典は凡例を閉じても常に開ける位置に置く。
 */
export function MapLegend({
  categories,
  lines,
  highlightLineId,
  onHighlightLine,
  hasWalkTransfers,
  hasStubs,
  credits,
  choosing = false,
}: MapLegendProps) {
  const [open, setOpen] = useState(() => !prefersCollapsedLegend());
  const [wasChoosing, setWasChoosing] = useState(choosing);
  if (wasChoosing !== choosing) {
    setWasChoosing(choosing);
    if (choosing) setOpen(false);
  }
  const [tab, setTab] = useState<'marks' | 'properties' | 'lines'>('marks');
  const current = tab === 'lines' && lines.length === 0 ? 'marks' : tab;
  const highlighted = lines.find((l) => l.id === highlightLineId);
  const tabs = [
    ['marks', '記号'],
    ['properties', '物件・駒'],
    ...(lines.length > 0 ? [['lines', `路線 ${lines.length}`]] : []),
  ] as [typeof tab, string][];

  return (
    <div className="map-legend">
      {open && (
        <div className="map-legend-panel">
          <div className="map-legend-tabs" role="tablist" aria-label="凡例の種類">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={current === id}
                className={current === id ? 'is-selected' : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {current === 'properties' ? (
            <ul className="map-legend-list" aria-label="物件と駒の凡例">
              {categories.map((category) => {
                const style = categoryStyle(category);
                return (
                  <li
                    key={category}
                    title={`物件駅の絵柄: 駅の物件で最も大きい業種(${style.motif})`}
                  >
                    <StationMarkIcon kind="property" category={category} />
                    {style.label}
                  </li>
                );
              })}
              <li title="物件1件につき玉1つ。所有者の色で塗り、未所有は白">
                <svg
                  width={20}
                  height={20}
                  viewBox="-11 -10 22 20"
                  aria-hidden="true"
                  className="legend-pips"
                >
                  <circle
                    cx={-6.5}
                    r={3.1}
                    className="station-pip station-pip--owned"
                    style={{ fill: PIECE_STYLES[0].color }}
                  />
                  <circle
                    r={3.1}
                    className="station-pip station-pip--owned"
                    style={{ fill: PIECE_STYLES[1].color }}
                  />
                  <circle cx={6.5} r={3.1} className="station-pip" />
                </svg>
                所有状況
              </li>
              <li
                className="map-legend-wide"
                title="色・形・番号で見分ける。金の縁取りで大きく描いた駒が手番。破産すると盤面から外れる"
              >
                <span className="legend-pieces" aria-hidden="true">
                  {PIECE_STYLES.map((_, i) => (
                    <PlayerPieceIcon key={i} playerId={String(i)} size={20} />
                  ))}
                </span>
                プレイヤーの駒(大きい駒が手番)
              </li>
            </ul>
          ) : current === 'marks' ? (
            <ul className="map-legend-list" aria-label="凡例">
              {MARKS.map((mark) => (
                <li key={mark.kind} title={mark.description}>
                  <StationMarkIcon kind={mark.kind} />
                  {mark.label}
                </li>
              ))}
              <li title="到着すると報酬">
                <svg width={20} height={20} viewBox="-17 -17 34 34" aria-hidden="true">
                  <circle r={8} className="station-shape station-shape--plain" />
                  <circle r={12.5} className="station-destination-ring" />
                  <path d="M5 -5 V-16 q 5 -2 10 1 v 6 q -5 -2.5 -10 -1" className="legend-flag" />
                </svg>
                目的地
              </li>
              <li title="サイコロの出目で移動できる駅。選んでから「移動する」で確定">
                <svg width={20} height={20} viewBox="-17 -17 34 34" aria-hidden="true">
                  <circle r={16} className="station-halo station-halo--static" />
                  <circle r={12} className="station-candidate-ring" />
                  <circle r={6} className="station-shape station-shape--plain" />
                </svg>
                移動候補
              </li>
              <li title="色・形・番号で見分ける。金の縁取りで大きく描いた駒が手番(「物件・駒」に一覧)">
                <PlayerPieceIcon playerId="0" size={20} />
                プレイヤーの駒
              </li>
              {lines.length === 0 && (
                <li title="駅と駅の接続。1区間で1マス進む">
                  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
                    <line x1={2} y1={10} x2={18} y2={10} className="legend-route" />
                  </svg>
                  路線
                </li>
              )}
              {hasWalkTransfers && (
                <li title="別マスの駅どうしの乗換。1マスとして数える">
                  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
                    <line x1={2} y1={10} x2={18} y2={10} className="legend-walk" />
                  </svg>
                  徒歩乗換
                </li>
              )}
              {hasStubs && (
                <li title="線路はこの先も続くが、ゲームの範囲はここまで">
                  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
                    <line x1={2} y1={10} x2={18} y2={10} className="legend-stub" />
                  </svg>
                  範囲外へ続く
                </li>
              )}
            </ul>
          ) : (
            <div className="map-legend-lines">
              <p className="map-legend-hint">選ぶとその路線だけを強調します</p>
              <ul aria-label="路線">
                {lines.map((line) => {
                  const selected = highlightLineId === line.id;
                  return (
                    <li key={line.id}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        className={selected ? 'is-selected' : undefined}
                        onClick={() => onHighlightLine(selected ? null : line.id)}
                      >
                        <span className="legend-line-sample" style={{ background: line.color }} />
                        <LineBadge line={line} />
                        {line.name}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      <div className="map-legend-footer">
        {highlighted && (
          <button
            type="button"
            className="map-tool map-tool--small"
            onClick={() => onHighlightLine(null)}
          >
            <Icon name="close" size={14} />
            {highlighted.name}の強調を解除
          </button>
        )}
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
