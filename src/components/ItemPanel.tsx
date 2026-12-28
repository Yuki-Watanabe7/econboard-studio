import type { GameState } from '../game/types';
import { MAX_INVENTORY_SIZE } from '../game/rules/items';
import { describeUsableTimings, getTurnActions } from '../game/rules/turnActions';
import { sampleItems } from '../game/sampleData';
import { ItemTile } from './art/ItemArt';

interface ItemPanelProps {
  G: GameState;
  currentPlayerId: string;
  onUseItem: (instanceId: string) => void;
  /** サイコロが転がっている最中など、画面の都合で一時的に使わせないとき */
  disabled?: boolean;
}

/**
 * 現在手番のプレイヤーの所持アイテム一覧と使用ボタン(アイテムごとにカードの絵札を添える)。
 * 使えるタイミングを常に示し、今使えないアイテムはその理由を出す(rules/turnActions.ts)。
 */
export function ItemPanel({ G, currentPlayerId, onUseItem, disabled = false }: ItemPanelProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;
  const items = getTurnActions(G, sampleItems).items;

  return (
    <section className="sheet-section">
      <h3>
        {player.name} の所持アイテム
        <span className="sheet-count">
          {player.inventory.length}/{MAX_INVENTORY_SIZE}
        </span>
      </h3>
      {items.length === 0 ? (
        <p className="muted">アイテムを所持していない</p>
      ) : (
        <ul className="item-list">
          {items.map(({ instanceId, definition, availability }) => {
            const usable = availability.available && !disabled;
            return (
              <li
                key={instanceId}
                className={`item-card ${availability.available ? 'item-card--usable' : ''}`}
              >
                <ItemTile definition={definition} size={48} className="item-art" />
                <div className="item-body">
                  <div className="item-main">
                    <span className="item-name">{definition.name}</span>
                    {availability.available && <span className="item-ready">今使える</span>}
                  </div>
                  <p className="item-description">{definition.description}</p>
                  <p className="item-timing">
                    {availability.available
                      ? describeUsableTimings(definition)
                      : `今は使えません — ${availability.reason}`}
                  </p>
                  <button
                    type="button"
                    className={`${usable ? 'button-primary' : 'button-secondary'} button-small`}
                    disabled={!usable}
                    onClick={() => onUseItem(instanceId)}
                    title={availability.available ? undefined : availability.reason}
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
