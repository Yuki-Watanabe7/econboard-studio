import { useState } from 'react';
import { getGameScenario } from '../game/scenarios';
import { SettlementHistory } from './results/Settlement';
import { ResultCard } from './results/ResultFeed';
import { buildResultRows, formatSignedMoney, isCashEventSettlement } from './results/results';
import type { GameLogEntry, GameState } from '../game/types';
import { LOG_ICONS } from './constants';
import { Icon } from './Icon';

interface GameLogProps {
  state: GameState;
  logs: GameLogEntry[];
  maxEntries?: number;
}

/** ゲームログ(新しいものが上) */
export function GameLog({ state, logs, maxEntries = 200 }: GameLogProps) {
  // 所持金イベントの直後の現金・保留は帯と同じ1件にまとめる。売却後の決済は別の記録。
  const { economicEvents, cashEvents } = getGameScenario(state);
  const context = { economicEvents, cashEvents, items: [] };
  const names = new Map(state.players.map((p) => [p.id, p.name]));
  const [limit, setLimit] = useState(maxEntries);
  const pending = state.gameOver && !logs.some((entry) => entry.detail?.kind === 'gameOver');
  const history = pending ? state.settlementHistory.slice(0, -1) : state.settlementHistory;
  const recent = [];
  let i = logs.length;
  while (i > 0 && recent.length < limit) {
    const end = i;
    i -= isCashEventSettlement(logs, i - 1) ? 2 : 1;
    const entry = logs[i];
    const kind = entry.detail?.kind;
    const [row] =
      kind && (entry.type === 'economy' || kind === 'cashEvent')
        ? buildResultRows(state, logs.slice(i, end), context, [])
        : [];
    recent.push({ entry, row: row?.art.type === 'event' ? row : undefined });
  }
  return (
    <section className="sheet-section">
      {history.length > 1 && (
        <details className="statement-log">
          <summary>決算・総資産の推移</summary>
          <SettlementHistory history={history} names={names} />
        </details>
      )}
      <ul className="game-log">
        {recent.map(({ entry, row }) => {
          if (row)
            return (
              <li className="log-event" key={entry.id}>
                <details>
                  <summary>
                    {entry.year}年目{entry.month}月 · {row.kicker} · {row.title}
                    {row.amounts.map(
                      (a) => ` · ${names.get(a.playerId)} ${formatSignedMoney(a.amount)}`,
                    )}
                  </summary>
                  <ResultCard row={row} names={names} history />
                </details>
              </li>
            );
          return (
            <li key={entry.id} className={`log-entry log-tone--${entry.type}`}>
              <span className="log-icon">
                <Icon name={LOG_ICONS[entry.type]} size={15} />
              </span>
              <span className="log-time">
                {entry.year}年目{entry.month}月
              </span>
              <span className="log-message">{entry.message}</span>
            </li>
          );
        })}
      </ul>
      {i > 0 && (
        <button type="button" onClick={() => setLimit(limit + maxEntries)}>
          さらに前の記録を見る
        </button>
      )}
    </section>
  );
}
