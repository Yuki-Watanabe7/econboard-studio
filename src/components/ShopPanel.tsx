import type { GameState } from '../game/types';
import { MAX_INVENTORY_SIZE, isInventoryFull } from '../game/rules/items';
import { sampleItems, shopOffers } from '../game/sampleData';
import { ItemTile } from './art/ItemArt';

interface ShopPanelProps {
  G: GameState;
  currentPlayerId: string;
  onBuy: (itemId: string) => void;
}

/**
 * ショップマス到着時に表示する購入パネル。
 * 現在手番のプレイヤーがショップマス(stationType: 'shop')にいる場合のみ描画する。
 */
export function ShopPanel({ G, currentPlayerId, onBuy }: ShopPanelProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;

  const station = G.map.stations.find((s) => s.id === player.currentStationId);
  if (station?.stationType !== 'shop') return null;

  const canBuyHere = !G.gameOver && G.turnStage === 'arrived' && !player.status.bankrupt;
  const full = isInventoryFull(player);

  return (
    <section className="sheet-section sheet-section--shop">
      <h3>ショップ({station.name})</h3>
      {full && (
        <p className="muted">所持上限({MAX_INVENTORY_SIZE}個)に達しているため購入できません。</p>
      )}
      <ul className="item-list">
        {shopOffers.map((offer) => {
          const definition = sampleItems.find((d) => d.id === offer.itemId);
          if (!definition) return null;
          const affordable = player.cash >= offer.price;
          const usable = canBuyHere && !full && affordable;
          const reason = !canBuyHere
            ? '今は購入できない'
            : full
              ? '所持上限に達している'
              : !affordable
                ? '現金が足りない'
                : undefined;
          return (
            <li key={offer.itemId} className="item-card">
              <ItemTile definition={definition} size={48} className="item-art" />
              <div className="item-body">
                <div className="item-main">
                  <span className="item-name">{definition.name}</span>
                  <span className="shop-price">{offer.price.toLocaleString()}G</span>
                </div>
                <p className="item-description">{definition.description}</p>
                <button
                  type="button"
                  className="button-primary button-small"
                  disabled={!usable}
                  onClick={() => onBuy(offer.itemId)}
                  title={reason}
                >
                  購入する
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
