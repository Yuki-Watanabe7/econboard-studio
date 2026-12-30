import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../game/initialState';
import { currentForecast } from '../../game/rules/news';
import { advanceMonth } from '../../game/rules/settlement';
import { buildHoldings } from '../../game/rules/holdings';
import { getGameScenario } from '../../game/scenarios';
import type { GameState } from '../../game/types';
import { giveProperty } from '../../game/__tests__/testUtils';
import { StationProperties } from '../assets/StationProperties';
import { buildResultRows } from '../results/results';
import { reactionFor } from '../results/reaction';
import { EconomicNews } from '../EconomicNews';

function render(state: GameState) {
  return renderToStaticMarkup(createElement(EconomicNews, { state, logs: state.logs }));
}

describe('経済ニュースの表示', () => {
  it.each([{}, { scenarioId: 'tokyo-subway' }])(
    '発表と判定を実際の順に1回ずつ記録する %o',
    (options) => {
      const start = createInitialState(2, options, () => 0);
      const may = advanceMonth(start, () => 0);
      for (const random of [0, 0.99]) {
        const state = advanceMonth(may, () => random);
        const logs = state.logs
          .filter((l) => l.type === 'economy')
          .map((l) => ({ ...l, message: '変更済み' }));
        const [pending, result, ...rest] = buildResultRows(
          state,
          logs,
          { ...getGameScenario(state), items: [] },
          [],
        );
        expect(rest).toEqual([]);
        expect(pending.art).toMatchObject({ signal: 'pending' });
        expect(reactionFor(pending)).toEqual({ guide: 'reporter', expression: 'curious' });
        expect(pending.holdings).toEqual([]);
        expect(pending.tags.some((t) => t.text.includes('実現時のみ'))).toBe(true);
        expect(pending.tags.every((t) => !t.trend)).toBe(true);
        expect(pending.kicker).toContain('6月');
        expect(result.kind).toBe(random === 0 ? 'economicEvent' : 'forecastMissed');
        if (random === 0) {
          expect(result.art).toMatchObject({ signal: 'up', major: true });
        } else {
          expect(result.art).toMatchObject({ signal: 'miss' });
        }
        expect(result.holdings).toEqual([]);
        expect(reactionFor(result)?.expression).toBe('calm');
        expect(result.tags.length > 0).toBe(random === 0);
        expect(result.title).not.toContain('変更済み');
      }
    },
  );

  it('判定前の業種別の見通し・実現した倍率と期限・予兆外れを区別する', () => {
    const april = createInitialState(2, {}, () => 0.99);
    const headline = currentForecast(april)!.event.forecastHeadline!;
    const html = render(april);
    expect(html).toContain('架空ニュース');
    expect(html).toContain(headline);
    expect(html).toContain('6月に判定');
    expect(html).toContain('60%');
    expect(html).toContain('data-signal="pending"');
    expect(html).toContain('評価額');
    const may = advanceMonth(april, () => 0);
    const realized = render(advanceMonth(may, () => 0));
    expect(realized).toContain('発生中の効果');
    expect(realized).toContain('11月まで');
    expect(realized).toContain('予兆が実現');
    const missed = render(advanceMonth(may, () => 0.9));
    expect(missed).toContain('発生せず');
    expect(missed).toContain('data-signal="miss"');
    expect(missed).not.toContain('11月まで');
  });

  it('物件のある駅で予兆の対象と倍率を示し、発生後は予兆の印を外す', () => {
    const start = giveProperty(createInitialState(2), '0', 'prop-harbor-seafood');
    const stationId = buildHoldings(start)[0].properties[0].station.id;
    const station = (G: GameState) =>
      renderToStaticMarkup(createElement(StationProperties, { G, stationId }));
    expect(station(start)).toContain('6月の予兆');
    expect(station(start)).toContain('+50%');
    const may = advanceMonth(start, () => 0);
    expect(station(advanceMonth(may, () => 0))).not.toContain('予兆');
  });
});
