import { useMemo, useState, type KeyboardEvent } from 'react';
import { sampleItems, shopOffers } from '../game/data/items';
import { distancesToDestination, isMoveAdjusted } from '../game/rules/movement';
import { buildArrivalPreview, type ArrivalPreview } from '../game/rules/preview';
import { shopCatalog, type ItemActionAvailability } from '../game/rules/turnActions';
import type { GameState, StationId } from '../game/types';
import { getGameScenario } from '../game/scenarios';
import { ModifierTags } from './assets/PropertyFacts';
import { SynergyChip } from './assets/SynergyFacts';
import { CategoryBadge } from './art/CategoryArt';
import { PlayerTag } from './art/PlayerPiece';
import { STATION_TYPE_STYLES, formatMoney, formatPercent } from './constants';
import { Icon } from './Icon';
import { dominantCategory, markerKind } from './map/markers';
import type { RouteModel } from './map/routeModel';
import { normalizeSearchText } from './map/search';
import { buildEdgeLineIndex, buildTravelLegs } from './map/travel';
import { LineBadge } from './RouteLayer';
import { formatSignedMoney } from './results/results';
import { StationMarkIcon } from './StationMark';
import { Die } from './turn/Die';

interface MovePanelProps {
  G: GameState;
  currentPlayerId: string;
  routeModel: RouteModel;
  selectedStationId: StationId | null;
  /** 選んでいる候補までの経路(出目の歩数ちょうどの合法な経路。盤面の下見・移動の演出と同じもの) */
  selectedPath?: StationId[] | null;
  onSelect: (stationId: StationId) => void;
  /** 候補を指したとき・指すのをやめたとき(null)。盤面に経路を下見として出す */
  onHover?: (stationId: StationId | null) => void;
  onConfirm: () => void;
  /** 候補を見比べた後に使える移動アイテム */
  afterRollItems?: ItemActionAvailability[];
  onUseItem?: (instanceId: string) => void;
}

type Filter = 'all' | 'property' | 'buyable';

/** 一覧の並び: 目的地 → 買える物件のある駅 → 物件のある駅 → その他(各グループ内は候補の順) */
function sortRank(preview: ArrivalPreview): number {
  if (preview.isDestination) return 0;
  if (preview.affordableCount > 0) return 1;
  if (preview.properties.length > 0) return 2;
  return 3;
}

/**
 * サイコロを振った後の「移動先」パネル。候補の一覧から駅を選ぶと、到着したら何があるか
 * (種別・目的地・物件の価格/収益率/所有者/今の所持金で買えるか)と、そこまでの経路を見比べられる。
 * 候補を指す・選ぶと盤面にも経路を出す。選ぶだけでは移動せず、「〇〇に移動する」で確定する。
 */
export function MovePanel({
  G,
  currentPlayerId,
  routeModel,
  selectedStationId,
  selectedPath = null,
  onSelect,
  onHover,
  onConfirm,
  afterRollItems = [],
  onUseItem,
}: MovePanelProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const player = G.players.find((p) => p.id === currentPlayerId);

  const distances = useMemo(
    () => distancesToDestination(G.map, G.currentDestinationStationId),
    [G.map, G.currentDestinationStationId],
  );
  const previews = useMemo(
    () =>
      G.reachableStationIds
        .map((id) => buildArrivalPreview(G, currentPlayerId, id, distances))
        .filter((p): p is ArrivalPreview => p !== null)
        .map((p, order) => ({ p, order }))
        .sort((a, b) => sortRank(a.p) - sortRank(b.p) || a.order - b.order)
        .map(({ p }) => p),
    [G, currentPlayerId, distances],
  );
  const q = normalizeSearchText(query);
  const visible = previews.filter((p) => {
    if (filter === 'property' && p.properties.length === 0) return false;
    if (filter === 'buyable' && p.affordableCount === 0) return false;
    return !q || normalizeSearchText(p.station.name).includes(q);
  });
  const selected = previews.find((p) => p.station.id === selectedStationId) ?? null;

  const adjusted = isMoveAdjusted(G);
  const measure = adjusted ? '歩数' : '出目';
  if (!player) return null;

  const handleListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (visible.length === 0) return;
    const index = visible.findIndex((p) => p.station.id === selectedStationId);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = visible[(index + step + visible.length) % visible.length];
    onSelect(next.station.id);
    const button = event.currentTarget.querySelector<HTMLButtonElement>(
      `[data-station-id="${next.station.id}"]`,
    );
    button?.focus();
  };

  return (
    <div className="move-panel">
      <section className="sheet-section move-candidates">
        <h3>
          移動先の候補 <span className="muted">{previews.length}駅</span>
        </h3>
        <div className="move-roll" aria-label={`移動 ${G.lastDiceRoll ?? 0}歩`}>
          <span className="move-roll-dice" aria-hidden="true">
            {G.lastDiceRolls.map((value, i) => (
              <Die key={`${G.diceRollCount}-${i}`} value={value} index={i} size={20} />
            ))}
          </span>
          <span className="move-roll-total">
            {adjusted ? '移動' : '出目'}{' '}
            <strong>
              {G.lastDiceRoll}
              {adjusted && '歩'}
            </strong>
            {(G.lastDiceRolls.length > 1 || adjusted) && (
              <span className="muted">
                ({G.lastDiceRolls.join(' + ')}
                {adjusted && ' − 1'})
              </span>
            )}
          </span>
          <span className="move-goal">
            <Icon name="flag" size={14} />
            {G.reachableStationIds.includes(G.currentDestinationStationId)
              ? `この${measure}で到着可・先着で報酬`
              : `この${measure}では目的地に止まれません`}
          </span>
          {onUseItem &&
            afterRollItems.map((item) => (
              <button
                key={item.instanceId}
                type="button"
                className="button-chip button-chip--item"
                onClick={() => onUseItem(item.instanceId)}
              >
                <Icon name="replay" size={15} />
                {item.definition.name}
                {item.definition.effect.type === 'shortenMove' && G.lastDiceRoll
                  ? `で${G.lastDiceRoll - 1}歩にする`
                  : 'で振り直す'}
              </button>
            ))}
        </div>
        <div className="move-filters">
          <div className="segmented" role="group" aria-label="候補の絞り込み">
            {(
              [
                ['all', 'すべて'],
                ['property', '物件あり'],
                ['buyable', '今買える'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                className={filter === id ? 'is-selected' : undefined}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {previews.length > 8 && (
            <input
              type="search"
              className="move-search"
              placeholder="候補を駅名で絞り込む"
              aria-label="候補を駅名で絞り込む"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </div>
        <ul className="candidate-list" aria-label="移動先の候補" onKeyDown={handleListKey}>
          {visible.length === 0 && <li className="muted">条件に合う候補はありません</li>}
          {visible.map((p) => {
            const isSelected = p.station.id === selectedStationId;
            return (
              <li key={p.station.id}>
                <button
                  type="button"
                  data-station-id={p.station.id}
                  className={`candidate-row ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelect(p.station.id)}
                  onPointerEnter={onHover ? () => onHover(p.station.id) : undefined}
                  onPointerLeave={onHover ? () => onHover(null) : undefined}
                >
                  <StationMarkIcon
                    kind={markerKind(p.station)}
                    category={dominantCategory(p.properties.map((x) => x.property))}
                    size={22}
                  />
                  <span className="candidate-name">
                    {p.station.name}
                    {p.properties.some((item) => item.news) && (
                      <span className="news-indicator">予兆</span>
                    )}
                    {!p.isDestination && <GoalDistance preview={p} />}
                  </span>
                  <span className="candidate-facts">
                    {p.isDestination && (
                      <span className="chip chip--destination">
                        <Icon name="flag" size={13} />
                        目的地 +{formatMoney(p.destinationReward)}
                      </span>
                    )}
                    {p.properties.length > 0 ? (
                      <span className="candidate-props">
                        物件{p.properties.length}
                        {p.affordableCount > 0 && (
                          <span className="chip-count">買える {p.affordableCount}</span>
                        )}
                      </span>
                    ) : (
                      p.stationType !== 'normal' && (
                        <span className="candidate-type">
                          {STATION_TYPE_STYLES[p.stationType].label}
                        </span>
                      )
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {selected ? (
        <ArrivalDetails
          preview={selected}
          cash={player.cash}
          G={G}
          routeModel={routeModel}
          path={selectedPath}
          onConfirm={onConfirm}
        />
      ) : (
        <section className="sheet-section move-empty">
          <Icon name="pin" size={20} />
          <p>
            地図か一覧で候補の駅を選ぶと、着いたときの物件や効果をここで確認できます。選ぶだけでは移動しません。
          </p>
        </section>
      )}
    </div>
  );
}

function GoalDistance({ preview }: { preview: ArrivalPreview }) {
  const { remainingSteps, stepsCloser } = preview;
  const closer = stepsCloser !== null && stepsCloser > 0;
  let change = '';
  if (stepsCloser !== null) {
    if (stepsCloser === 0) change = '同じ';
    else change = `${Math.abs(stepsCloser)}歩${closer ? '近づく' : '遠ざかる'}`;
  }
  return (
    <span className="goal-distance">
      {remainingSteps === null ? '目的地への経路なし' : `目的地まで最短${remainingSteps}歩`}
      {change && <span className={closer ? 'goal-closer' : undefined}>・{change}</span>}
    </span>
  );
}

const OUTLOOK_LABEL = {
  affordable: '購入可',
  short: '資金不足',
  ownedBySelf: '自分が所有',
  ownedByOther: '所有済み',
} as const;

/** 選んだ候補に着いたら何があるか(参考情報)と、移動の確定ボタン */
export function ArrivalDetails({
  preview,
  cash,
  G,
  routeModel,
  path = null,
  onConfirm,
}: {
  preview: ArrivalPreview;
  cash: number;
  G: GameState;
  routeModel: RouteModel;
  /** 出発駅からこの駅までの経路(省略時は経路を出さない) */
  path?: StationId[] | null;
  onConfirm: () => void;
}) {
  const { station } = preview;
  const region = G.map.regions.find((r) => r.id === station.regionId);
  const typeStyle =
    station.stationType === 'normal' ? null : STATION_TYPE_STYLES[station.stationType];
  const lineById = new Map(routeModel.lines.map((l) => [l.id, l]));
  const lines = (routeModel.linesByStation.get(station.id) ?? []).map((id) => lineById.get(id)!);
  const members = routeModel.membersByStation.get(station.id) ?? [];

  return (
    <section className="sheet-section arrival" aria-label={`${station.name} に着いたら`}>
      <div className="arrival-head">
        <StationMarkIcon
          kind={markerKind(station)}
          category={dominantCategory(preview.properties.map((x) => x.property))}
          size={28}
        />
        <div>
          <h3>{station.name}</h3>
          <span className="muted">{region?.name ?? station.regionId}</span>
        </div>
      </div>
      <ul className="arrival-facts">
        <li>
          <span className="figure-label">種別</span>
          <span>
            {typeStyle ? (
              <>
                {typeStyle.label}
                <span className="figure-note"> — {typeStyle.description}</span>
              </>
            ) : station.propertyIds.length > 0 ? (
              '物件のある駅'
            ) : (
              '通常の駅'
            )}
          </span>
        </li>
        <li>
          <span className="figure-label">目的地</span>
          {preview.isDestination ? (
            <span className="arrival-destination">
              <Icon name="flag" size={14} />
              目的地(到着で +{formatMoney(preview.destinationReward)})
            </span>
          ) : (
            <GoalDistance preview={preview} />
          )}
        </li>
        {lines.length > 0 && (
          <li>
            <span className="figure-label">路線</span>
            <span className="arrival-lines">
              {lines.map((line) => (
                <LineBadge key={line.id} line={line} />
              ))}
            </span>
          </li>
        )}
        {members.length > 1 && (
          <li>
            <span className="figure-label">駅群</span>
            <span>{members.map((m) => m.name).join('・')}</span>
          </li>
        )}
        {path && path.length > 1 && (
          <li>
            <span className="figure-label">経路</span>
            <RouteSummary path={path} G={G} routeModel={routeModel} />
          </li>
        )}
      </ul>
      {station.stationType === 'shop' && (
        <>
          <h4 className="arrival-subhead">ショップの品揃え</h4>
          <ul className="arrival-facts arrival-shop">
            {shopCatalog(station, sampleItems, shopOffers).map(({ offer, definition }) => (
              <li key={offer.itemId}>
                <span>
                  {definition.name}
                  <span className="figure-note">{definition.description}</span>
                </span>
                <strong>{formatMoney(offer.price)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}

      <h4 className="arrival-subhead">
        物件
        <span className="muted">所持金 {formatMoney(cash)}</span>
      </h4>
      {preview.properties.length === 0 ? (
        <p className="arrival-none">この駅に物件はありません。</p>
      ) : (
        <>
          <table className="arrival-table">
            <thead>
              <tr>
                <th scope="col">物件</th>
                <th scope="col">価格</th>
                <th scope="col">収益率</th>
                <th scope="col">所有者・購入</th>
              </tr>
            </thead>
            <tbody>
              {preview.properties.map(
                ({
                  property,
                  effectiveYieldRate,
                  income,
                  forecast,
                  news,
                  modifiers,
                  outlook,
                  shortfall,
                  synergyBonus,
                  synergyGain,
                }) => {
                  const owner = G.players.find((p) => p.id === property.ownerPlayerId);
                  return (
                    <tr key={property.id}>
                      <th scope="row">
                        <span className="arrival-property">{property.name}</span>
                        <CategoryBadge category={property.category} />
                        <SynergyChip
                          bonus={synergyBonus}
                          prefix={property.ownerPlayerId === null ? '買うと相乗' : '相乗'}
                          title={
                            property.ownerPlayerId === null
                              ? `買うと商圏・産業の相乗効果がつく(保有物件を含む年換算収益 ${formatSignedMoney(synergyGain)})`
                              : '商圏・産業の相乗効果による収益の加算'
                          }
                        />
                        <ModifierTags
                          appraisal={{ news, modifiers }}
                          economicEvents={getGameScenario(G).economicEvents}
                          compact
                        />
                      </th>
                      <td>{formatMoney(property.price)}</td>
                      <td title={`年換算収益 ${formatMoney(income)}`}>
                        {formatPercent(effectiveYieldRate)}
                        <span className="figure-note">3月末 {formatMoney(forecast)}</span>
                      </td>
                      <td>
                        {owner ? (
                          <PlayerTag
                            playerId={owner.id}
                            name={owner.name}
                            suffix={outlook === 'ownedBySelf' ? '(自分)' : undefined}
                          />
                        ) : (
                          <span className={`outlook outlook--${outlook}`}>
                            {OUTLOOK_LABEL[outlook]}
                            {outlook === 'short' && (
                              <span className="figure-note">あと{formatMoney(shortfall)}</span>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                },
              )}
            </tbody>
          </table>
          <p className="arrival-note">
            購入できるかは今の所持金での目安です。到着時の出来事で所持金が変わることがあります。
          </p>
        </>
      )}

      <button type="button" className="button-primary arrival-confirm" onClick={onConfirm}>
        <Icon name="train" />
        {station.name}に移動する
      </button>
    </section>
  );
}

/**
 * 出発駅から候補までの経路を、同じ路線で進む区間ごとに示す(例: [M] 大手町 → 東京 → 銀座 / [G] → 京橋)。
 * 歩数はアイテムの調整を含む。統合した駅マスの中の乗換は歩数に数えず、別マスへの徒歩乗換は1駅として示す。
 */
export function RouteSummary({
  path,
  G,
  routeModel,
}: {
  path: StationId[];
  G: GameState;
  routeModel: RouteModel;
}) {
  const steps = path.length - 1;
  const legs = useMemo(
    () => buildTravelLegs(path, buildEdgeLineIndex(G.map, routeModel)),
    [path, G.map, routeModel],
  );
  const nameOf = (id: StationId) => G.map.stations.find((s) => s.id === id)?.name ?? id;
  const lineById = new Map(routeModel.lines.map((l) => [l.id, l]));
  // 折り返しは、折り返さずには出目ちょうどに進めない移動の救済でだけ起きる(rules/movement.ts の allowsTurnaround)
  const turnarounds = path.filter((id, i) => i >= 2 && path[i - 2] === id).length;
  return (
    <div className="route-summary">
      <span className="route-summary-count">
        {steps}駅先
        {turnarounds > 0 && <span className="figure-note">(行き止まりで折り返す)</span>}
      </span>
      <ol
        className="route-legs"
        aria-label={`${nameOf(path[0])}から${nameOf(path[steps])}までの経路`}
      >
        {legs.map((leg, i) => {
          const line = leg.lineId ? lineById.get(leg.lineId) : undefined;
          const names = leg.stationIds.slice(i === 0 ? 0 : 1).map(nameOf);
          return (
            <li key={i} className="route-leg">
              {line ? (
                <LineBadge line={line} />
              ) : leg.kind === 'walk' ? (
                <span className="route-leg-walk">徒歩</span>
              ) : null}
              <span className="route-leg-stations">
                {i > 0 && '→ '}
                {names.join(' → ')}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
