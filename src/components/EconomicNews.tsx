import { currentForecast, REALIZATION_CHANCE, type forecastForProperty } from '../game/rules/news';
import { getGameScenario } from '../game/scenarios';
import type { GameLogEntry, GameState } from '../game/types';
import { GameLog } from './GameLog';
import { economicTags, effectTags } from './results/results';

export function ForecastTag({ news }: { news: ReturnType<typeof forecastForProperty> }) {
  if (!news) return null;
  const effects = effectTags(news.effects).map((tag) => tag.text);
  return (
    <span className="news-indicator">
      {news.due.month}月の予兆 · {effects.join('・')}
    </span>
  );
}

/** 発表中の見通しと、実際に金額へ反映中の出来事を分けて示す。 */
export function EconomicNews({ state, logs }: { state: GameState; logs: GameLogEntry[] }) {
  const pending = currentForecast(state);
  const { activeModifiers } = state.economicState;
  const events = getGameScenario(state).economicEvents;
  const active = events.flatMap((event) => {
    const modifier = activeModifiers.find((m) => m.sourceEventId === event.id);
    return modifier ? [{ event, tags: economicTags(state, event, modifier.expiresAfter) }] : [];
  });
  const recent = logs.filter((entry) => entry.type === 'economy');
  return (
    <>
      <section className="sheet-section">
        <h3>ゲーム内の架空ニュース</h3>
        {pending ? (
          <div className="news-outlook">
            <strong>
              予兆 · {pending.due.year}年目{pending.due.month}月に判定
            </strong>
            <p>{pending.event.forecastHeadline}</p>
            <b>{pending.event.name}の可能性</b>
            {effectTags(pending.event.effects, state).map(({ text }) => (
              <div key={text}>{text}</div>
            ))}
            <p className="muted">
              実現すれば
              {pending.event.durationMonths === null
                ? '期限なし'
                : `${pending.event.durationMonths}か月間`}
              。判定時の実現率は{REALIZATION_CHANCE * 100}
              %です。イベント駅で先に起きることもあります。
            </p>
            <p>予兆は現在の金額や3月末の見込みに含みません。</p>
          </div>
        ) : (
          <p className="muted">現在、判定待ちの予兆はありません。</p>
        )}
      </section>
      <section className="sheet-section">
        <h3>発生中の効果</h3>
        {active.length === 0 && <p className="muted">現在、効果はありません。</p>}
        {active.map(({ event, tags }) => (
          <div key={event.id} className="news-event">
            <b>{event.name}</b>
            {tags.map(({ text, trend }) => (
              <div key={text} className={trend ? `modifier-effect is-${trend}` : 'muted'}>
                {text}
              </div>
            ))}
          </div>
        ))}
      </section>
      {recent.length > 0 && (
        <section className="sheet-section">
          <h3>最近の発表と結果</h3>
          <GameLog logs={recent} maxEntries={5} />
        </section>
      )}
    </>
  );
}
