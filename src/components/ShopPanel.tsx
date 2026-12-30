import type { ShopActions } from '../game/rules/turnActions';
import { MAX_INVENTORY_SIZE } from '../game/rules/items';
import type { GameState, ItemId } from '../game/types';
import { ItemTile } from './art/ItemArt';
import { formatMoney } from './constants';
import { Icon } from './Icon';
import { TimingChips } from './ItemPanel';

interface ShopPanelProps {
  /** 画面に見せている状態 */
  G: GameState;
  currentPlayerId: string;
  /** 品ごとの購入可否(rules/turnActions.ts の getShopActions)。ショップにいなければ null */
  shop: ShopActions | null;
  /** 連打を防ぐため操作を受け付けない間は true(押しても捨てられる) */
  locked?: boolean;
  onBuy: (itemId: ItemId) => void;
}

/**
 * ショップマスの品揃え。品ごとに絵札・値札・使えるタイミング・効果と、今買えるか(買えないなら理由)を出す。
 * 現在手番のプレイヤーがショップマスにいるときだけ描画する。購入の可否はルール層の判定をそのまま使う。
 */
export function ShopPanel({ G, currentPlayerId, shop, locked = false, onBuy }: ShopPanelProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  const station = G.map.stations.find((s) => s.id === shop?.stationId);
  if (!player || !shop || !station) return null;
  const emptySlots = MAX_INVENTORY_SIZE - player.inventory.length;

  return (
    <section className="sheet-section shop" aria-label={`${station.name} のショップ`}>
      <h3>
        <Icon name="bag" size={16} />
        ショップ({station.name})
        <span className="sheet-count">所持金 {formatMoney(player.cash)}</span>
      </h3>
      <p className={`shop-capacity ${shop.inventoryFull ? 'is-full' : ''}`}>
        {shop.inventoryFull
          ? `所持上限(${MAX_INVENTORY_SIZE}個)に達しています。アイテムを使うと空きができます。`
          : `あと${emptySlots}個まで持てます(${player.inventory.length}/${MAX_INVENTORY_SIZE})`}
      </p>
      <ul className="shop-shelf">
        {shop.offers.map(({ offer, definition, availability }) => {
          const id = `shop-${offer.itemId}`;
          return (
            <li
              key={offer.itemId}
              className={`shop-item ${availability.available ? 'shop-item--buyable' : ''}`}
              aria-labelledby={id}
            >
              <ItemTile definition={definition} size={52} className="item-art" />
              <div className="shop-item-body">
                <div className="shop-item-head">
                  <span id={id} className="item-name">
                    {definition.name}
                  </span>
                  <span className="price-tag">{formatMoney(offer.price)}</span>
                </div>
                <TimingChips definition={definition} turnStage={null} />
                <p className="item-description">{definition.description}</p>
                {definition.effect.type === 'purchaseDiscount' &&
                  offer.price < definition.effect.limit && (
                    <p className="figure-note">
                      {formatMoney(offer.price * 10)}を超える物件なら割引額が券代を上回ります。
                    </p>
                  )}
                <div className="shop-item-action">
                  <button
                    type="button"
                    className={`${availability.available ? 'button-primary' : 'button-secondary'} button-small ${
                      availability.available && locked ? 'is-arming' : ''
                    }`}
                    disabled={!availability.available}
                    aria-disabled={(availability.available && locked) || undefined}
                    aria-describedby={`${id}-note`}
                    onClick={() => onBuy(offer.itemId)}
                  >
                    {formatMoney(offer.price)}で買う
                  </button>
                  <span
                    id={`${id}-note`}
                    className={availability.available ? 'property-after' : 'action-reason'}
                  >
                    {availability.available ? (
                      <>購入後の現金 {formatMoney(player.cash - offer.price)}</>
                    ) : (
                      <>
                        <Icon name="info" size={13} />
                        {availability.reason}
                      </>
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
