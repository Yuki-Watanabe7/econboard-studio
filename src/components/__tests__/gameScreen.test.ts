import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { lineMap } from '../../game/__tests__/testUtils';
import { createInitialState } from '../../game/initialState';
import { finalizeGame } from '../../game/rules/settlement';
import { getScenario } from '../../game/scenarios';
import type { GameState } from '../../game/types';
import { GameBoard, type GameBoardProps } from '../GameBoard';
import { MapStage } from '../MapStage';
import { mapBounds } from '../scenery/geometry';

/** boardgame.io の Client を通さずに盤面を描く(画面が使う ctx と moves だけを渡す) */
function renderBoard(G: GameState, props: Partial<GameBoardProps> = {}): string {
  const moves = new Proxy({}, { get: () => vi.fn() });
  return renderToStaticMarkup(
    createElement(GameBoard, {
      G,
      ctx: { currentPlayer: G.currentPlayerId },
      moves,
      session: { seed: 'screen-seed', startedAt: Date.now() },
      onExitToSetup: vi.fn(),
      ...props,
    } as unknown as GameBoardProps),
  );
}

describe('ゲーム画面のレイアウト', () => {
  it.each(['econopolis', 'tokyo-subway'])(
    '%s: 年月・目的地・手番・全プレイヤーの要約を常に表示する',
    (scenarioId) => {
      const G = createInitialState(3, { scenarioId });
      const html = renderBoard(G);
      const destination = G.map.stations.find((s) => s.id === G.currentDestinationStationId)!;
      expect(html).toContain('<strong>1</strong>年目 <strong>4</strong>月');
      expect(html).toContain(destination.name);
      expect(html).toContain('プレイヤー1 の手番');
      for (const player of G.players) expect(html).toContain(player.name);
      expect(html.match(/class="player-card[ "]/g)).toHaveLength(3);
      expect(html).toContain('サイコロを振る');
    },
  );

  it('物件・アイテム・トレード・ログは閉じたパネルのタブとして置き、開くまで中身を出さない', () => {
    const html = renderBoard(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    for (const label of ['物件', 'アイテム', 'トレード', 'ログ']) {
      expect(html).toContain(`<span class="side-rail-label">${label}</span>`);
    }
    expect(html).not.toContain('side-sheet');
    expect(html).not.toContain('の物件</h3>');
    expect(html).not.toContain('買い取りの提案');
  });

  it('通常プレイでは開発用パネルもその入口も表示しない', () => {
    const html = renderBoard(createInitialState(2));
    expect(html).not.toContain('開発用');
    expect(html).not.toContain('GameState を表示');
  });

  it('開発者向けに有効にしたときだけ入口を出し、パネル本体は開くまで出さない', () => {
    const html = renderBoard(createInitialState(2), { debugEnabled: true });
    expect(html).toContain('開発用');
    expect(html).not.toContain('開発用パネル');
  });

  it('ゲーム終了時は結果を盤面に重ね、同じ設定での再プレイとセットアップへの導線を出す', () => {
    const G = finalizeGame(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    const html = renderBoard(G, { onReplay: vi.fn() });
    expect(html).toContain('role="dialog"');
    expect(html).toContain('同じ設定でもう一度');
    expect(html).toContain('セットアップに戻る');
    expect(html).toContain('盤面を見る');
    expect(html).toContain('結果を見る');
    expect(html).not.toContain('サイコロを振る');
  });
});

describe('盤面の表示', () => {
  it('小さいマップは画面に合わせて拡大し、大きいマップは原寸でスクロールして見る', () => {
    const econopolis = createInitialState(2, { scenarioId: 'econopolis' });
    const small = mapBounds(econopolis.map);
    const econHtml = renderBoard(econopolis);
    expect(econHtml).toContain('map-stage--fit');
    expect(econHtml).toContain(`viewBox="0 0 ${small.width} ${small.height}"`);
    expect(econHtml).toContain('scenery--econopolis');

    const tokyo = createInitialState(2, { scenarioId: 'tokyo-subway' });
    const large = mapBounds(tokyo.map);
    const tokyoHtml = renderBoard(tokyo);
    expect(tokyoHtml).toContain('map-stage--scroll');
    expect(tokyoHtml).toContain(`width="${large.width}" height="${large.height}"`);
    expect(tokyoHtml).toContain('scenery--tokyo');
    // 原寸表示では現在地・目的地・駅の検索で見る位置を動かせる
    expect(tokyoHtml).toContain('現在地');
    expect(tokyoHtml).toContain('駅を表示');
  });

  it('地理データを使うシナリオは出典を盤面から開ける', () => {
    const html = renderBoard(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    expect(html).toContain('地理データの出典');
    for (const credit of getScenario('tokyo-subway').geography!.credits!) {
      expect(html).toContain(credit.label);
    }
  });

  it('外観が未登録のシナリオのマップも共通の背景と駅で描ける', () => {
    const html = renderToStaticMarkup(
      createElement(MapStage, {
        map: lineMap,
        scenarioId: 'unknown-city',
        players: [],
        currentPlayerId: '0',
        reachableStationIds: ['B'],
        destinationStationId: 'D',
        onStationClick: vi.fn(),
      }),
    );
    expect(html).toContain('scenery--default');
    for (const station of lineMap.stations) expect(html).toContain(station.name);
    expect(html).toContain('aria-label="B駅に移動"');
    expect(html).toContain('station-destination-ring');
  });
});
