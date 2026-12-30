import { MAX_INVENTORY_SIZE, itemTimingOf } from '../game/rules/items';
import type { ItemActionAvailability } from '../game/rules/turnActions';
import type { GameState, ItemDefinition, ItemUsageTiming, TurnStage } from '../game/types';
import { ItemTile } from './art/ItemArt';
import { Icon } from './Icon';

/** 使えるタイミングの短い呼び方(手番の流れの順) */
const TIMINGS: { id: ItemUsageTiming; label: string }[] = [
  { id: 'beforeRoll', label: '振る前' },
  { id: 'afterRoll', label: '振った後' },
  { id: 'afterArrival', label: '到着後' },
];

/**
 * アイテムを使えるタイミングを手番の流れの順に並べた札。使えるタイミングを塗り、
 * turnStage を渡すと今の手番のタイミングに印を付ける(ショップの品揃えでは渡さない)。
 */
export function TimingChips({
  definition,
  turnStage,
}: {
  definition: Pick<ItemDefinition, 'usableTimings'>;
  turnStage: TurnStage | null;
}) {
  const now = turnStage ? itemTimingOf(turnStage) : null;
  const label = `使えるタイミング: ${TIMINGS.filter((t) => definition.usableTimings.includes(t.id))
    .map((t) => t.label)
    .join('・')}`;
  return (
    <span className="timing-chips" role="img" aria-label={label} title={label}>
      {TIMINGS.map((t) => {
        const usable = definition.usableTimings.includes(t.id);
        return (
          <span
            key={t.id}
            className={['timing-chip', usable && 'is-usable', t.id === now && 'is-now']
              .filter(Boolean)
              .join(' ')}
            aria-hidden="true"
          >
            {t.label}
          </span>
        );
      })}
    </span>
  );
}

interface ItemPanelProps {
  /** 画面に見せている状態 */
  G: GameState;
  currentPlayerId: string;
  /** 所持アイテムごとの使用可否(rules/turnActions.ts の getTurnActions の items) */
  items: ItemActionAvailability[];
  onUseItem: (instanceId: string) => void;
  /** サイコロが転がっている最中など、画面の都合で一時的に使わせないとき */
  disabled?: boolean;
  /** 連打を防ぐため操作を受け付けない間は true(押しても捨てられる) */
  locked?: boolean;
}

/**
 * 現在手番のプレイヤーの所持アイテム。所持上限の枠を並べ、アイテムごとに絵札・使えるタイミング
 * (手番の流れの中の位置)・効果と、今使えるか(使えないなら理由)を出す。判定は rules/turnActions.ts。
 */
export function ItemPanel({
  G,
  currentPlayerId,
  items,
  onUseItem,
  disabled = false,
  locked = false,
}: ItemPanelProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;
  const emptySlots = Math.max(0, MAX_INVENTORY_SIZE - items.length);
  const turnStage = G.gameOver ? null : G.turnStage;

  return (
    <section className="sheet-section" aria-label={`${player.name} の所持アイテム`}>
      <h3>
        {player.name} の所持アイテム
        <span className="sheet-count">
          {player.inventory.length}/{MAX_INVENTORY_SIZE}
        </span>
      </h3>
      <ul className="item-list">
        {items.map(({ instanceId, definition, availability }) => {
          const usable = availability.available && !disabled;
          const id = `item-${instanceId}`;
          return (
            <li
              key={instanceId}
              className={`item-card ${availability.available ? 'item-card--usable' : ''}`}
              aria-labelledby={id}
            >
              <ItemTile definition={definition} size={48} className="item-art" />
              <div className="item-body">
                <div className="item-main">
                  <span id={id} className="item-name">
                    {definition.name}
                  </span>
                  {availability.available && <span className="item-ready">今使える</span>}
                </div>
                <TimingChips definition={definition} turnStage={turnStage} />
                <p className="item-description">{definition.description}</p>
                <div className="item-action">
                  {!availability.available && (
                    <span className="action-reason">
                      <Icon name="info" size={13} />
                      今は使えません — {availability.reason}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`${usable ? 'button-primary' : 'button-secondary'} button-small ${
                      usable && locked ? 'is-arming' : ''
                    }`}
                    disabled={!usable}
                    aria-disabled={(usable && locked) || undefined}
                    onClick={() => onUseItem(instanceId)}
                  >
                    {definition.effect.type === 'purchaseDiscount' ? '次の購入に使う' : '使う'}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
        {Array.from({ length: emptySlots }, (_, i) => (
          <li key={`empty-${i}`} className="item-slot-empty" aria-hidden="true">
            空き枠
          </li>
        ))}
      </ul>
      {items.length === 0 && (
        <p className="muted">
          アイテムを持っていません。アイテムマスに着くと入手でき、ショップマスでは買えます。
        </p>
      )}
    </section>
  );
}
