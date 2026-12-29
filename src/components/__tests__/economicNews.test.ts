import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../game/initialState';
import { currentForecast } from '../../game/rules/news';
import { advanceMonth } from '../../game/rules/settlement';
import { buildHoldings } from '../../game/rules/holdings';
import type { GameState } from '../../game/types';
import { giveProperty } from '../../game/__tests__/testUtils';
import { StationProperties } from '../assets/StationProperties';
import { EconomicNews } from '../EconomicNews';

function render(state: GameState) {
  return renderToStaticMarkup(createElement(EconomicNews, { state, logs: state.logs }));
}

describe('経済ニュースの表示', () => {
  it('判定前の業種別の見通し・実現した倍率と期限・予兆外れを区別する', () => {
    const april = createInitialState(2, {}, () => 0.99);
    const headline = currentForecast(april)!.event.forecastHeadline!;
    const html = render(april);
    expect(html).toContain('架空ニュース');
    expect(html).toContain(headline);
    expect(html).toContain('6月に判定');
    expect(html).toContain('60%');
    expect(html).toContain('評価額');
    const may = advanceMonth(april, () => 0);
    const realized = render(advanceMonth(may, () => 0));
    expect(realized).toContain('発生中の効果');
    expect(realized).toContain('11月まで');
    expect(realized).toContain('予兆が実現');
    const missed = render(advanceMonth(may, () => 0.9));
    expect(missed).toContain('発生せず');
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
