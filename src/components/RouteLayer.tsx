import type { GameMap } from '../game/types';
import type { RouteModel } from './map/routeModel';

interface RouteLayerProps {
  map: GameMap;
  model: RouteModel;
  /** 強調表示する路線(凡例などで選んだもの)。null ならすべて通常表示 */
  highlightLineId: string | null;
  /** 路線記号の札の拡大率(引いた表示で読めるようにする) */
  markScale: number;
}

/**
 * 路線(色付きの線)・徒歩乗換(点線)・範囲外へ続く端・路線記号の札を描く。
 * 線は移動に使う接続の上だけに引き、同じ接続を通る路線は平行にずらして並べる。
 */
export function RouteLayer({ map, model, highlightLineId, markScale }: RouteLayerProps) {
  const position = new Map(map.stations.map((s) => [s.id, s.position]));
  const lineById = new Map(model.lines.map((l) => [l.id, l]));
  const dim = (lineId: string) =>
    highlightLineId !== null && highlightLineId !== lineId ? ' is-dimmed' : '';
  const edgeLine = (edge: { id: string; fromStationId: string; toStationId: string }) => {
    const from = position.get(edge.fromStationId);
    const to = position.get(edge.toStationId);
    if (!from || !to) return null;
    return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  };

  return (
    <g className={`route-layer ${highlightLineId ? 'route-layer--highlight' : ''}`}>
      <g className="route-casings">
        {model.segments.map((s) => (
          <line
            key={s.key}
            x1={s.from.x}
            y1={s.from.y}
            x2={s.to.x}
            y2={s.to.y}
            className={'route-casing' + dim(s.lineId)}
          />
        ))}
        {model.plainEdges.map((edge) => {
          const p = edgeLine(edge);
          return p && <line key={edge.id} {...p} className="route-casing route-casing--plain" />;
        })}
      </g>
      {model.plainEdges.length > 0 && (
        <g className="route-plain">
          {model.plainEdges.map((edge) => {
            const p = edgeLine(edge);
            return p && <line key={edge.id} {...p} className="route-edge" />;
          })}
        </g>
      )}
      {model.lines.map((line) => (
        <g
          key={line.id}
          className={'route-line' + dim(line.id)}
          data-line-id={line.id}
          stroke={line.color}
        >
          <title>{line.name}</title>
          {model.segments
            .filter((s) => s.lineId === line.id)
            .map((s) => (
              <line key={s.key} x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} />
            ))}
        </g>
      ))}
      {model.walkEdges.length > 0 && (
        <g className="route-walks">
          <title>徒歩乗換(1マスとして数える)</title>
          {model.walkEdges.map((edge) => {
            const p = edgeLine(edge);
            return p && <line key={edge.id} {...p} />;
          })}
        </g>
      )}
      {model.stubs.map((stub) => {
        const line = lineById.get(stub.lineId)!;
        return (
          <g key={stub.key} className={'route-stub' + dim(stub.lineId)}>
            <title>{`${line.name} ${stub.label}`}</title>
            <line
              x1={stub.from.x}
              y1={stub.from.y}
              x2={stub.to.x}
              y2={stub.to.y}
              stroke={line.color}
            />
          </g>
        );
      })}
      <g className="line-badges">
        {model.badges.map((badge) => {
          const line = lineById.get(badge.lineId)!;
          const size = badge.kind === 'terminus' ? 19 : 15;
          return (
            <g
              key={badge.key}
              className={`line-badge line-badge--${badge.kind}` + dim(badge.lineId)}
              transform={`translate(${badge.x} ${badge.y}) scale(${markScale})`}
            >
              <title>{line.name}</title>
              <rect
                x={-size / 2}
                y={-size / 2}
                width={size}
                height={size}
                rx={size * 0.28}
                fill={line.color}
              />
              <text
                y={size * 0.32}
                textAnchor="middle"
                fill={line.textColor}
                style={{ fontSize: size * 0.68 }}
              >
                {line.symbol}
              </text>
            </g>
          );
        })}
      </g>
    </g>
  );
}

/** 路線記号の札(駅情報・凡例・候補一覧の HTML 内で使う) */
export function LineBadge({
  line,
  number,
}: {
  line: { name: string; symbol: string; color: string; textColor: string };
  /** 駅番号を添える場合 */
  number?: string;
}) {
  return (
    <span
      className="line-chip"
      style={{ background: line.color, color: line.textColor }}
      title={line.name}
    >
      <span className="line-chip-symbol" aria-hidden="true">
        {number ?? line.symbol}
      </span>
      <span className="visually-hidden">
        {line.name}
        {number && ` ${number}`}
      </span>
    </span>
  );
}
