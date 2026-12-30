import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { giveProperty } from '../../game/__tests__/testUtils';
import { createInitialState } from '../../game/initialState';
import { declareBankruptcy } from '../../game/rules/bankruptcy';
import { finalizeGame } from '../../game/rules/settlement';
import { getPropertyActions, getShopActions, getTurnActions } from '../../game/rules/turnActions';
import { sampleItems, shopOffers } from '../../game/sampleData';
import type { GameState } from '../../game/types';
import { pieceStyle } from '../art/pieces';
import { GameBoard, type GameBoardProps } from '../GameBoard';
import { ItemPanel } from '../ItemPanel';
import { PlayerSummary } from '../PlayerSummary';
import { PropertyList } from '../PropertyList';
import { ShopPanel } from '../ShopPanel';

function renderBoard(G: GameState): string {
  const moves = new Proxy({}, { get: () => vi.fn() });
  return renderToStaticMarkup(
    createElement(GameBoard, {
      G,
      ctx: { currentPlayer: G.currentPlayerId },
      moves,
      session: { seed: 'graphics-seed', startedAt: Date.now() },
      onExitToSetup: vi.fn(),
    } as unknown as GameBoardProps),
  );
}

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

/** 盤面の HTML から1つの駅の <g> の範囲だけを取り出す(次の駅の開始まで) */
function stationMarkup(html: string, stationId: string): string {
  const start = html.indexOf(`data-station-id="${stationId}"`);
  expect(start).toBeGreaterThan(-1);
  const next = html.indexOf('data-station-id="', start + 1);
  return html.slice(start, next === -1 ? undefined : next);
}

/** 盤面の SVG の範囲(盤面の外のプレイヤー表示などを除く) */
function mapMarkup(html: string): string {
  return html.slice(
    html.indexOf('class="map-canvas'),
    html.indexOf('</svg>', html.indexOf('class="piece-layer"')),
  );
}

describe('盤面の駒', () => {
  it.each([
    ['econopolis', 2],
    ['tokyo-subway', 3],
    ['tokyo-subway', 4],
  ])('%s・%i人: 全員の駒を1つずつ描き、手番の駒だけを目立たせる', (scenarioId, n) => {
    const G = createInitialState(n, { scenarioId });
    const map = mapMarkup(renderBoard(G));
    expect(count(map, /class="map-piece[ "]/g)).toBe(n);
    expect(count(map, /map-piece--active/g)).toBe(1);
    expect(map).toContain(`data-player-id="${G.currentPlayerId}"`);
    for (const player of G.players) {
      expect(map).toContain(`data-player-id="${player.id}"`);
      expect(map).toContain(`piece--${pieceStyle(player.id).model}`);
    }
    // 開始時は全員が同じ駅にいるため、台は1つにまとまる
    expect(count(map, /class="piece-stand"/g)).toBe(1);
  });

  it('プレイヤー表示・手番の操作部にも盤面と同じ駒を出す', () => {
    const G = createInitialState(4, { scenarioId: 'tokyo-subway' });
    const html = renderBoard(G);
    const hud = html.slice(html.indexOf('class="game-hud"'));
    for (const player of G.players) {
      expect(hud).toContain(`piece--${pieceStyle(player.id).model}`);
    }
    expect(count(hud, /class="piece-icon player-card-piece"/g)).toBe(4);
    expect(hud).toMatch(/action-dock-title"><svg class="piece-icon/);
  });

  it('破産したプレイヤーの駒は盤面から外し、プレイヤー表示では灰色の駒にする', () => {
    const result = declareBankruptcy(createInitialState(3, { scenarioId: 'tokyo-subway' }), '2');
    if (!result.ok) throw new Error(result.reason);
    const html = renderBoard(result.state);
    const map = mapMarkup(html);
    expect(count(map, /class="map-piece[ "]/g)).toBe(2);
    expect(map).not.toContain('data-player-id="2"');
    const hud = html.slice(html.indexOf('class="game-hud"'));
    expect(count(hud, /piece--retired/g)).toBe(1);
    expect(hud).toContain('piece-retired-mark');
  });

  it('ゲーム終了後は手番の駒を目立たせない', () => {
    const G = finalizeGame(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    const map = mapMarkup(renderBoard(G));
    expect(count(map, /class="map-piece[ "]/g)).toBe(2);
    expect(map).not.toContain('map-piece--active');
  });
});

describe('盤面の物件駅・駅種別の絵柄', () => {
  it('物件駅は主な業種の絵柄を描き、物件1件につき所有状況の玉を所有者の色で付ける', () => {
    let G = createInitialState(2, { scenarioId: 'tokyo-subway' });
    // 大手町: 弁当店(飲食)・ビジネスホテル(観光)・データセンター(テック)・信託銀行(金融)。価格の合計が最大のテックを描く
    const properties = G.properties.filter((p) => p.stationId === 'M18');
    expect(properties.map((p) => p.category).sort()).toEqual([
      'finance',
      'food',
      'tech',
      'tourism',
    ]);
    G = giveProperty(G, '1', properties[0].id);
    const station = stationMarkup(renderBoard(G), 'M18');
    expect(station).toContain('category-glyph--tech');
    expect(count(station, /class="station-pip[ "]/g)).toBe(4);
    expect(count(station, /station-pip--owned/g)).toBe(1);
    expect(station).toContain(`fill:${pieceStyle('1').color}`);
  });

  it('駅種別は形と線画のピクトグラムで描く(文字の記号は使わない)', () => {
    const G = createInitialState(2, { scenarioId: 'econopolis' });
    const html = renderBoard(G);
    for (const station of G.map.stations.filter((s) => s.stationType !== 'normal')) {
      const markup = stationMarkup(html, station.id);
      expect(markup).toContain('class="station-pictogram"');
      expect(markup).not.toContain('station-glyph');
      // 物件もある種別の駅は、業種の小さな印と所有状況の玉を添える
      if (station.propertyIds.length > 0) {
        expect(markup).toContain('station-badge');
        expect(count(markup, /class="station-pip[ "]/g)).toBe(station.propertyIds.length);
      }
    }
  });
});

describe('パネルの物件・アイテムの絵柄', () => {
  it('物件一覧は物件ごとに業種の絵札とチップを出し、所有者を駒で示す', () => {
    let G = createInitialState(2, { scenarioId: 'tokyo-subway' });
    const dataCenter = G.properties.find((p) => p.stationId === 'M18' && p.category === 'tech')!;
    G = giveProperty(G, '1', dataCenter.id);
    const html = renderToStaticMarkup(
      createElement(PropertyList, {
        G,
        currentPlayerId: '0',
        actions: getPropertyActions(G),
        economicEvents: [],
        onBuy: vi.fn(),
      }),
    );
    expect(html).toContain('aria-label="テック(電波の出るオフィスビル)"');
    expect(html).toContain('aria-label="飲食(湯気の立つどんぶり)"');
    expect(html).toContain('aria-label="観光(観覧車)"');
    expect(html).toContain('aria-label="金融(列柱のある銀行)"');
    expect(count(html, /class="category-badge"/g)).toBe(4);
    expect(html).toMatch(
      /class="player-tag"[^>]*><svg class="piece-icon[^"]*"[^>]*>.*?piece--commuter/,
    );
    expect(html).toContain('プレイヤー2 の物件</span>');
  });

  it('所持アイテムとショップの品はカードの絵札で表示する', () => {
    const G = createInitialState(2, { scenarioId: 'tokyo-subway' });
    const items = renderToStaticMarkup(
      createElement(ItemPanel, {
        G,
        currentPlayerId: '0',
        items: getTurnActions(G, sampleItems).items,
        onUseItem: vi.fn(),
      }),
    );
    expect(items).toContain('aria-label="臨時収入の書類(書類と硬貨)"');
    expect(items).toContain('aria-label="ダブルダイス(サイコロ2個)"');

    const shop = G.map.stations.find((s) => s.stationType === 'shop')!;
    const atShop: GameState = {
      ...G,
      turnStage: 'arrived',
      players: G.players.map((p) => (p.id === '0' ? { ...p, currentStationId: shop.id } : p)),
    };
    const html = renderToStaticMarkup(
      createElement(ShopPanel, {
        G: atShop,
        currentPlayerId: '0',
        shop: getShopActions(atShop, sampleItems, shopOffers),
        onBuy: vi.fn(),
      }),
    );
    expect(count(html, /class="art-tile art-tile--card/g)).toBe(shop.shopOffers!.length);
    expect(html).toContain('物件購入優待券');
    expect(html).not.toContain('トリプルダイス');
    expect(html).toContain('aria-label="サイコロの振り直し(振り直しの矢印とサイコロ)"');
  });

  it('プレイヤー表示に集めた物件の業種と件数、所持アイテムと空き枠を出す', () => {
    let G = createInitialState(2, { scenarioId: 'tokyo-subway' });
    const food = G.properties.filter((p) => p.category === 'food').slice(0, 2);
    const industry = G.properties.find((p) => p.category === 'industry')!;
    for (const p of [...food, industry]) G = giveProperty(G, '0', p.id);
    const html = renderToStaticMarkup(createElement(PlayerSummary, { G, currentPlayerId: '0' }));
    const [first, second] = html.split('class="player-card ').slice(1);
    expect(first).toContain('aria-label="飲食 2件"');
    expect(first).toContain('aria-label="工業 1件"');
    expect(first).toContain('aria-label="所持アイテム 2/3"');
    expect(count(first, /class="collection-item"/g)).toBe(2);
    expect(count(first, /class="collection-slot"/g)).toBe(1);
    expect(second).toContain('物件なし');
  });
});
