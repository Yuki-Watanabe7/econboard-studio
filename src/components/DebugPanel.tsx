import { isEventActive } from '../game/rules/economy';
import type { GameState } from '../game/types';
import { getGameScenario } from '../game/scenarios';
import { Icon } from './Icon';

interface DebugPanelProps {
  G: GameState;
  onTriggerEvent: (eventId: string) => void;
  onTriggerCashEvent: (cashEventId: string) => void;
  onForceBankruptcy: (playerId: string) => void;
  onClose: () => void;
}

/**
 * 開発用パネル: 経済イベント・所持金イベント・破産の手動発火と GameState の確認。
 * 通常プレイには出さず、URL に ?debug=1 を付けて開いたときだけヘッダーの「開発用」から開ける。
 */
export function DebugPanel({
  G,
  onTriggerEvent,
  onTriggerCashEvent,
  onForceBankruptcy,
  onClose,
}: DebugPanelProps) {
  const { name, economicEvents, cashEvents } = getGameScenario(G);
  // map はサイズが大きく不変なので JSON 表示からは省く
  const rest = { ...G, map: `(${G.map.name} — 表示省略)` };

  return (
    <section className="debug-panel" aria-label="開発用パネル">
      <header className="debug-panel-head">
        <h2>
          <Icon name="wrench" size={16} />
          開発用パネル
        </h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="開発用パネルを閉じる"
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="debug-panel-body">
        <div className="debug-events">
          <p className="muted">{name}の経済イベントを選んで発生させる</p>
          <div className="button-row">
            {economicEvents.map((event) => (
              <button
                type="button"
                key={event.id}
                onClick={() => onTriggerEvent(event.id)}
                title={event.description}
                disabled={G.gameOver || isEventActive(G, event)}
              >
                {event.name}
              </button>
            ))}
          </div>
          {G.economicState.activeModifiers.length > 0 && (
            <p className="muted">有効な経済効果: {G.economicState.activeModifiers.length}件</p>
          )}
        </div>
        <div className="debug-events">
          <p className="muted">{name}の所持金イベントを現在の手番で発生させる</p>
          <div className="button-row">
            {cashEvents.map((event) => (
              <button
                type="button"
                key={event.id}
                onClick={() => onTriggerCashEvent(event.id)}
                title={event.description}
                disabled={G.gameOver}
              >
                {event.name}
              </button>
            ))}
          </div>
        </div>
        <div className="debug-events">
          <p className="muted">強制破産(支払い系の所持金イベントからも発生する):</p>
          <div className="button-row">
            {G.players.map((player) => (
              <button
                type="button"
                key={player.id}
                onClick={() => onForceBankruptcy(player.id)}
                disabled={G.gameOver || player.status.bankrupt}
              >
                {player.name}を破産
              </button>
            ))}
          </div>
        </div>
        <details>
          <summary>GameState を表示(map を除く)</summary>
          <pre className="debug-json">{JSON.stringify(rest, null, 2)}</pre>
        </details>
      </div>
    </section>
  );
}
