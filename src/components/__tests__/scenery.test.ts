import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { lineMap } from '../../game/__tests__/testUtils';
import { getScenario, listScenarios } from '../../game/scenarios';
import { DEFAULT_APPEARANCE, getScenarioAppearance } from '../scenery';
import { DefaultScenery } from '../scenery/DefaultScenery';
import {
  anchorStationIds,
  mapBounds,
  resolveAnchor,
  resolveAnchors,
  smoothPath,
} from '../scenery/geometry';
import { SUMIDA_RIVER, TOKYO_SCENERY_ANCHORS } from '../scenery/tokyoLayout';

describe('シナリオ固有の外観', () => {
  it('登録済みの両シナリオは専用の外観を持ち、未登録のシナリオは共通の外観で描く', () => {
    for (const { id } of listScenarios()) {
      expect(getScenarioAppearance(id)).not.toBe(DEFAULT_APPEARANCE);
    }
    expect(getScenarioAppearance('unknown-city')).toBe(DEFAULT_APPEARANCE);
  });

  it('東京の背景(川・海岸・緑地)が基準にする駅はすべて東京地下鉄のマップにある', () => {
    const tokyo = getScenario('tokyo-subway').map;
    const ids = new Set(tokyo.stations.map((s) => s.id));
    const referenced = TOKYO_SCENERY_ANCHORS.flatMap(anchorStationIds);
    expect(referenced.length).toBeGreaterThan(20);
    expect(referenced.filter((id) => !ids.has(id))).toEqual([]);
    for (const anchor of TOKYO_SCENERY_ANCHORS) expect(resolveAnchor(tokyo, anchor)).not.toBeNull();
  });

  it('隅田川は浅草と本所吾妻橋、月島と築地の間など、2駅の中点を通る', () => {
    const tokyo = getScenario('tokyo-subway').map;
    const position = (id: string) => tokyo.stations.find((s) => s.id === id)!.position;
    const points = resolveAnchors(tokyo, SUMIDA_RIVER);
    const midpoint = (a: string, b: string) => ({
      x: (position(a).x + position(b).x) / 2,
      y: (position(a).y + position(b).y) / 2,
    });
    expect(points).toContainEqual(midpoint('G19', 'A19'));
    expect(points).toContainEqual(midpoint('H11', 'Y21'));
  });

  it('外観を用意していないマップも、地域と駅のデータだけで背景を描ける', () => {
    const { width, height } = mapBounds(lineMap);
    const svg = renderToStaticMarkup(
      createElement(
        'svg',
        null,
        createElement(DefaultScenery, { map: lineMap, width, height, idPrefix: 't' }),
      ),
    );
    expect(svg).toContain('scenery--default');
    expect(svg).toContain('テスト地域');
    expect(svg).toContain('url(#t-blocks)');
  });
});

describe('背景の座標計算', () => {
  it('盤面の大きさは駅の最大座標に駅名の余白を足したもの', () => {
    const map = getScenario('econopolis').map;
    expect(mapBounds(map)).toEqual({
      width: Math.max(...map.stations.map((s) => s.position.x)) + 85,
      height: Math.max(...map.stations.map((s) => s.position.y)) + 65,
    });
  });

  it('存在しない駅を基準にした点は無視する', () => {
    expect(resolveAnchor(lineMap, { station: 'missing' })).toBeNull();
    expect(resolveAnchor(lineMap, { between: ['A', 'missing'] })).toBeNull();
    expect(
      resolveAnchors(lineMap, [{ station: 'missing' }, { x: 1, y: 2 }, { station: 'B', dx: 5 }]),
    ).toEqual([
      { x: 1, y: 2 },
      { x: lineMap.stations[1].position.x + 5, y: 0 },
    ]);
  });

  it('曲線は最初の点から始まり最後の点で終わる', () => {
    const d = smoothPath([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ]);
    expect(d.startsWith('M0 0')).toBe(true);
    expect(d.endsWith(' 20 0')).toBe(true);
    expect(smoothPath([{ x: 0, y: 0 }])).toBe('');
  });
});
