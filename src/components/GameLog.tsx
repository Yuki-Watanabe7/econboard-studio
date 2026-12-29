import type { GameLogEntry } from '../game/types';
import { LOG_ICONS } from './constants';
import { Icon } from './Icon';

interface GameLogProps {
  logs: GameLogEntry[];
  maxEntries?: number;
}

/** ゲームログ(新しいものが上) */
export function GameLog({ logs, maxEntries = 200 }: GameLogProps) {
  const recent = logs.slice(-maxEntries).reverse();
  return (
    <section className="sheet-section">
      <ul className="game-log">
        {recent.map((entry) => (
          <li key={entry.id} className={`log-entry log-tone--${entry.type}`}>
            <span className="log-icon">
              <Icon name={LOG_ICONS[entry.type]} size={15} />
            </span>
            <span className="log-time">
              {entry.year}年目{entry.month}月
            </span>
            <span className="log-message">{entry.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
