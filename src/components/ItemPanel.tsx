import type { GameState } from '../game/types';
import { MAX_INVENTORY_SIZE, isItemUsableNow } from '../game/rules/items';
import { sampleItems } from '../game/sampleData';
import { ItemTile } from './art/ItemArt';

interface ItemPanelProps {
  G: GameState;
  currentPlayerId: string;
  onUseItem: (instanceId: string) => void;
}

/** 現在手番のプレイヤーの所持アイテム一覧と使用ボタン(アイテムごとにカードの絵札を添える) */
export function ItemPanel({ G, currentPlayerId, onUseItem }: ItemPanelProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;

  return (
    <section className="sheet-section">
      <h3>
        {player.name} の所持アイテム
        <span className="sheet-count">
          {player.inventory.length}/{MAX_INVENTORY_SIZE}
        </span>
      </h3>
      {player.inventory.length === 0 ? (
        <p className="muted">アイテムを所持していない</p>
      ) : (
        <ul className="item-list">
          {player.inventory.map((inventoryItem) => {
            const definition = sampleItems.find((d) => d.id === inventoryItem.itemId);
            if (!definition) return null;
            const usable =
              !G.gameOver && !player.status.bankrupt && isItemUsableNow(definition, G.turnStage);
            return (
              <li key={inventoryItem.instanceId} className="item-card">
                <ItemTile definition={definition} size={48} className="item-art" />
                <div className="item-body">
                  <div className="item-main">
                    <span className="item-name">{definition.name}</span>
                  </div>
                  <p className="item-description">{definition.description}</p>
                  <button
                    type="button"
                    className="button-secondary button-small"
                    disabled={!usable}
                    onClick={() => onUseItem(inventoryItem.instanceId)}
                    title={usable ? undefined : '今のタイミングでは使用できない'}
                  >
                    使用する
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
