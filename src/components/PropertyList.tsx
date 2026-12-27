import type { GameState, Property, PropertyId } from '../game/types';
import { calculatePropertyIncome } from '../game/rules/economy';
import { formatRate } from '../game/rules/propertyValuation';
import { CategoryBadge, CategoryTile } from './art/CategoryArt';
import { PlayerTag } from './art/PlayerPiece';
import { formatMoney, playerColor } from './constants';

/** 基準価格からの変動表示(年次価格改定の結果)。変動がなければ何も出さない */
function PriceTrend({ property }: { property: Property }) {
  if (property.price === property.basePrice) return null;
  const rate = (property.price - property.basePrice) / property.basePrice;
  const direction = rate > 0 ? 'up' : 'down';
  return (
    <span
      className={`price-trend price-trend--${direction}`}
      title={`基準価格 ${property.basePrice.toLocaleString()}G`}
    >
      {rate > 0 ? '▲' : '▼'}
      {formatRate(rate)}
    </span>
  );
}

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
  G: GameState;
  currentPlayerId: string;
  canBuy: boolean;
  onBuy: (propertyId: PropertyId) => void;
}

/** 現在プレイヤーがいる駅の物件一覧と購入ボタン(物件ごとに業種の絵札を添える) */
export function PropertyList({ G, currentPlayerId, canBuy, onBuy }: PropertyListProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;
  const station = G.map.stations.find((s) => s.id === player.currentStationId);
  if (!station) return null;
  const properties = G.properties.filter((p) => p.stationId === station.id);

  return (
    <section className="sheet-section">
      <h3>{station.name} の物件</h3>
      {properties.length === 0 && <p className="muted">この駅に物件はない</p>}
      {properties.length > 0 && !canBuy && !G.gameOver && (
        <p className="muted">駅に到着した手番で購入できる</p>
      )}
      <ul className="property-list">
        {properties.map((property) => {
          const income = calculatePropertyIncome(property, station.regionId, G.economicState);
          const owner = property.ownerPlayerId
            ? G.players.find((p) => p.id === property.ownerPlayerId)
            : null;
          const affordable = player.cash >= property.price;
          return (
            <li
              key={property.id}
              className={`property-card ${owner ? 'property-card--owned' : ''}`}
              style={owner ? { borderLeftColor: playerColor(owner.id) } : undefined}
            >
              <div className="property-main">
                <CategoryTile category={property.category} size={44} className="property-art" />
                <div className="property-title">
                  <span className="property-name">{property.name}</span>
                  <CategoryBadge category={property.category} />
                </div>
              </div>
              <div className="property-figures">
                <div>
                  <span className="figure-label">価格</span>
                  <span className="figure-value">
                    {formatMoney(property.price)} <PriceTrend property={property} />
                  </span>
                </div>
                <div>
                  <span className="figure-label">年間収益</span>
                  <span className="figure-value">
                    {formatMoney(income)}
                    <span className="figure-note">
                      ({Math.round(property.baseYieldRate * 100)}%)
                    </span>
                  </span>
                </div>
              </div>
              <div className="property-levels">
                <Level label="リスク" value={property.riskLevel} />
                <Level label="成長性" value={property.growthPotential} />
              </div>
              {property.description && (
                <p className="property-description">{property.description}</p>
              )}
              <div className="property-action">
                {owner ? (
                  <PlayerTag playerId={owner.id} name={owner.name} suffix=" 所有" />
                ) : canBuy ? (
                  <button
                    type="button"
                    className="button-primary button-small"
                    disabled={!affordable}
                    onClick={() => onBuy(property.id)}
                    title={affordable ? undefined : '現金が足りません'}
                  >
                    購入する
                  </button>
                ) : (
                  <span className="muted">未所有</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
