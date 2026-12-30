import type { CSSProperties } from 'react';
import {
  appraiseStationProperties,
  previewPurchaseSynergy,
  type PropertyAppraisal,
} from '../game/rules/holdings';
import type { PropertyActions, PropertyPurchaseAction } from '../game/rules/turnActions';
import type { EconomicEvent, GameState, PropertyId } from '../game/types';
import { CategoryBadge, CategoryTile } from './art/CategoryArt';
import { PlayerTag } from './art/PlayerPiece';
import { ModifierTags, MoneyGlossary, PropertyFigures } from './assets/PropertyFacts';
import { PurchaseSynergy, SynergyGlossary } from './assets/SynergyFacts';
import { formatYield } from './assets/assets';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';

/** 1〜3 の段階を点で表す */
function Level({ label, value }: { label: string; value: number }) {
  return (
    <span className="level" aria-label={`${label} ${value}`}>
      {label}
      <span className="level-dots" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={n <= value ? 'is-on' : undefined} />
        ))}
      </span>
    </span>
  );
}

interface PropertyListProps {
  /** 画面に見せている状態(移動の演出の間は移動前の状態) */
  G: GameState;
  currentPlayerId: string;
  /** 現在手番のプレイヤーがいる駅の物件の購入可否(rules/turnActions.ts の getPropertyActions) */
  actions: PropertyActions;
  economicEvents: EconomicEvent[];
  /** 連打を防ぐため操作を受け付けない間は true(押しても捨てられる) */
  locked?: boolean;
  onSell?: () => void;
  onBuy: (propertyId: PropertyId) => void;
  /** 所有者の名前から、その人の保有資産を開く */
  onShowHoldings?: (playerId: string) => void;
}

/**
 * 現在手番のプレイヤーがいる駅の物件。物件ごとに業種の絵札・価格・収益見込み・所有者と、
 * 今買えるか(買えないなら理由)を1枚のカードにまとめ、買える物件は「〇〇Gで購入」で買う。
 * 購入の可否はルール層の判定(getPropertyActions)をそのまま使い、画面では判定しない。
 */
export function PropertyList({
  G,
  currentPlayerId,
  actions,
  economicEvents,
  locked = false,
  onBuy,
  onSell,
  onShowHoldings,
}: PropertyListProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  const station = G.map.stations.find((s) => s.id === actions.stationId);
  if (!player || !station) return null;
  const appraisals = appraiseStationProperties(G, station.id);
  const actionOf = new Map(actions.properties.map((a) => [a.propertyId, a]));
  const unowned = actions.properties.filter(
    (a) => a.outlook === 'affordable' || a.outlook === 'short',
  );
  const buyable = actions.properties.filter((a) => a.availability.available);

  return (
    <section className="sheet-section property-sheet" aria-label={`${station.name} の物件`}>
      <h3>
        {station.name} の物件
        <span className="sheet-count">所持金 {formatMoney(player.cash)}</span>
      </h3>
      {!!G.purchaseDiscountLimit && (
        <p className="property-summary">
          優待適用中・次の1件が10%引き(最大{formatMoney(G.purchaseDiscountLimit)}
          )。手番終了で失効します。
        </p>
      )}
      {appraisals.length === 0 ? (
        <p className="muted">この駅に物件はありません。</p>
      ) : (
        <p className="property-summary">
          {appraisals.length}件のうち未所有 {unowned.length}件
          {buyable.length > 0 && <strong>(今買える {buyable.length}件)</strong>}
        </p>
      )}
      {onSell && (
        <button type="button" className="button-secondary button-small" onClick={onSell}>
          保有物件を売却して資金を作る
        </button>
      )}
      <ul className="property-list">
        {appraisals.map((appraisal) => {
          const action = actionOf.get(appraisal.property.id);
          return action ? (
            <PurchaseCard
              key={appraisal.property.id}
              G={G}
              playerId={currentPlayerId}
              appraisal={appraisal}
              action={action}
              cash={player.cash}
              economicEvents={economicEvents}
              locked={locked}
              onBuy={onBuy}
              onShowHoldings={onShowHoldings}
            />
          ) : null;
        })}
      </ul>
      {appraisals.length > 0 && (
        <>
          <SynergyGlossary />
          <MoneyGlossary />
        </>
      )}
    </section>
  );
}

const STATUS_LABEL = {
  affordable: '未所有',
  short: '資金不足',
  ownedBySelf: '所有中',
  ownedByOther: '所有済み',
} as const;

function PurchaseCard({
  G,
  playerId,
  appraisal,
  action,
  cash,
  economicEvents,
  locked,
  onBuy,
  onShowHoldings,
}: {
  G: GameState;
  /** 購入する人(現在手番のプレイヤー) */
  playerId: string;
  appraisal: PropertyAppraisal;
  action: PropertyPurchaseAction;
  cash: number;
  economicEvents: EconomicEvent[];
  locked: boolean;
  onBuy: (propertyId: PropertyId) => void;
  onShowHoldings?: (playerId: string) => void;
}) {
  const { property } = appraisal;
  const owner = property.ownerPlayerId
    ? G.players.find((p) => p.id === property.ownerPlayerId)
    : undefined;
  const { outlook, availability } = action;
  const status = availability.available ? '購入できます' : STATUS_LABEL[outlook];
  const titleId = `property-${property.id}`;
  // 未所有なら、手番のプレイヤーが買った場合の相乗効果(保有物件への波及・競う相手への影響を含む)
  const synergy = owner ? null : previewPurchaseSynergy(G, playerId, property.id);
  return (
    <li
      className={`property-card property-card--${outlook} ${availability.available ? 'property-card--buyable' : ''}`}
      style={owner ? ({ '--owner-color': playerColor(owner.id) } as CSSProperties) : undefined}
      aria-labelledby={titleId}
    >
      <div className="property-main">
        <CategoryTile category={property.category} size={46} className="property-art" />
        <div className="property-title">
          <span id={titleId} className="property-name">
            {property.name}
          </span>
          <CategoryBadge category={property.category} />
        </div>
        <span
          className={`property-status property-status--${availability.available ? 'buyable' : outlook}`}
        >
          {outlook === 'ownedBySelf' && <Icon name="check" size={13} />}
          {status}
        </span>
      </div>
      <PropertyFigures appraisal={appraisal} />
      <ModifierTags appraisal={appraisal} economicEvents={economicEvents} />
      {synergy && <PurchaseSynergy G={G} preview={synergy} economicEvents={economicEvents} />}
      <div className="property-levels">
        {appraisal.revision ? (
          <>
            <Level
              label={`振れ幅 ±${formatYield(appraisal.revision.amplitude)}`}
              value={property.riskLevel}
            />
            <Level
              label={`成長率 ${appraisal.revision.drift > 0 ? '+' : ''}${formatYield(appraisal.revision.drift)}`}
              value={property.growthPotential}
            />
          </>
        ) : (
          <span className="muted">最終年のため価格改定なし</span>
        )}
      </div>
      {property.description && <p className="property-description">{property.description}</p>}
      <div className="property-action">
        {owner ? (
          <OwnerLine ownerId={owner.id} ownerName={owner.name} onShowHoldings={onShowHoldings} />
        ) : (
          <>
            <button
              type="button"
              className={`${availability.available ? 'button-primary' : 'button-secondary'} property-buy ${
                availability.available && locked ? 'is-arming' : ''
              }`}
              disabled={!availability.available}
              aria-disabled={(availability.available && locked) || undefined}
              aria-describedby={`${titleId}-note`}
              onClick={() => onBuy(property.id)}
            >
              <Icon name="building" size={16} />
              {formatMoney(action.purchasePrice)}で購入
            </button>
            <span
              id={`${titleId}-note`}
              className={availability.available ? 'property-after' : 'action-reason'}
            >
              {availability.available ? (
                <>購入後の現金 {formatMoney(cash - action.purchasePrice)}</>
              ) : (
                <>
                  <Icon name="info" size={13} />
                  {availability.reason}
                </>
              )}
            </span>
          </>
        )}
      </div>
    </li>
  );
}

/** 持ち主(押すとその人の保有資産を開く) */
function OwnerLine({
  ownerId,
  ownerName,
  onShowHoldings,
}: {
  ownerId: string;
  ownerName: string;
  onShowHoldings?: (playerId: string) => void;
}) {
  const tag = <PlayerTag playerId={ownerId} name={ownerName} suffix=" の物件" />;
  return onShowHoldings ? (
    <button
      type="button"
      className="owner-link"
      onClick={() => onShowHoldings(ownerId)}
      title={`${ownerName}の保有資産を見る`}
    >
      {tag}
      <Icon name="chevronRight" size={14} />
    </button>
  ) : (
    tag
  );
}
