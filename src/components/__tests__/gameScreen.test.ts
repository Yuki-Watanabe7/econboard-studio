import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { giveProperty, lineMap } from '../../game/__tests__/testUtils';
import { createInitialState } from '../../game/initialState';
import { applyDiceRoll } from '../../game/rules/movement';
import { finalizeGame } from '../../game/rules/settlement';
import { getPropertyActions, getTurnActions } from '../../game/rules/turnActions';
import { sampleItems } from '../../game/sampleData';
import { getScenario } from '../../game/scenarios';
import type { GameState } from '../../game/types';
import { ActionDock } from '../ActionDock';
import { GameBoard, type GameBoardProps } from '../GameBoard';
import { buildRouteModel } from '../map/routeModel';
import { MapStage } from '../MapStage';
import { MovePanel } from '../MovePanel';
import { getScenarioAppearance } from '../scenery';
import { mapBounds } from '../scenery/geometry';
import { StationInfoCard } from '../StationInfoCard';
import { rollTiming } from '../turn/motion';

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
      expect(html).toContain(`先着 +${G.currentDestinationReward.toLocaleString()}G`);
      expect(html.match(/class="player-distance"/g)).toHaveLength(G.players.length);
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
    expect(html).toContain('同率優勝');
    expect(html).toContain('最終決算');
    expect(html).toContain('決算の内訳・総資産の推移');
    expect(html).not.toContain('サイコロを振る');
  });
});

describe('盤面の表示', () => {
  it.each(['econopolis', 'tokyo-subway'])(
    '%s: どのシナリオも同じパン・ズーム操作と駅へのジャンプ・検索を備える',
    (scenarioId) => {
      const G = createInitialState(2, { scenarioId });
      const { width, height } = mapBounds(G.map);
      const html = renderBoard(G);
      // 画面の大きさを測る前(サーバー描画)は地図全体を表示する
      expect(html).toContain(`viewBox="0 0 ${width} ${height}"`);
      expect(html).toContain(`scenery--${scenarioId === 'econopolis' ? 'econopolis' : 'tokyo'}`);
      for (const label of ['aria-label="拡大"', 'aria-label="縮小"', 'aria-label="全体を表示"']) {
        expect(html).toContain(label);
      }
      expect(html).toContain('現在地');
      expect(html).toContain('目的地');
      expect(html).toContain('駅を表示');
      expect(html).toContain('placeholder="駅名・駅番号で探す"');
    },
  );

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
        onSelectStation: vi.fn(),
      }),
    );
    expect(html).toContain('scenery--default');
    for (const station of lineMap.stations) expect(html).toContain(station.name);
    expect(html).toContain('aria-label="移動候補 B駅(物件なし)"');
    expect(html).toContain('station-destination-ring');
    // 地理データがなければ路線色を付けず、共通の線で接続を描く
    expect(html).toContain('class="route-edge"');
    expect(html).not.toContain('route-line');
  });
});

describe('移動先の選択と到着プレビュー', () => {
  /** 東京地下鉄で大手町からサイコロ1を出し、移動先を選ぶ段階にする */
  function rolledTokyo(): GameState {
    const G = createInitialState(2, { scenarioId: 'tokyo-subway', startingItemIds: [] });
    const rolled = applyDiceRoll(G, G.currentPlayerId, 1, () => 0);
    if (!rolled.ok) throw new Error(rolled.reason);
    return rolled.state;
  }
  const tokyoModel = () => {
    const scenario = getScenario('tokyo-subway');
    const appearance = getScenarioAppearance('tokyo-subway');
    return buildRouteModel(scenario.map, scenario.geography, appearance.lineStyles);
  };

  it('サイコロ後は「移動先」パネルを開き、候補だけを操作対象にして、選ぶまで移動を確定できない', () => {
    const G = rolledTokyo();
    expect(G.turnStage).toBe('awaitingDestination');
    const html = renderBoard(G);
    expect(html).toContain('<span class="side-rail-label">移動先</span>');
    expect(html).toContain(
      `移動先の候補 <span class="muted">${G.reachableStationIds.length}駅</span>`,
    );
    expect(html.match(/class="candidate-row/g)).toHaveLength(G.reachableStationIds.length);
    // 盤面で押せる駅は候補だけ。候補以外は薄くして選べないことを示す
    expect(html.match(/aria-label="移動候補 /g)).toHaveLength(G.reachableStationIds.length);
    expect(html.match(/station--muted/g)).toHaveLength(
      G.map.stations.length - G.reachableStationIds.length,
    );
    expect(html).toContain(
      'class="button-quiet" disabled="" title="盤面の青い輪か一覧から行き先を選ぶと、移動できます"',
    );
    expect(html).toContain('選ぶだけでは移動しません');
    expect(html).not.toContain('サイコロを振る');
  });

  it('移動先を選ぶ前は「移動先」タブを出さない', () => {
    const html = renderBoard(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    expect(html).not.toContain('<span class="side-rail-label">移動先</span>');
  });

  it('選んだ候補の種別・目的地・物件の価格/収益率/所有者/購入可否を表示し、確定ボタンで移動する', () => {
    let G = rolledTokyo();
    const target = G.reachableStationIds
      .map((id) => G.map.stations.find((s) => s.id === id)!)
      .find((s) => s.propertyIds.length >= 2)!;
    const [first, second] = G.properties.filter((p) => p.stationId === target.id);
    G = giveProperty(G, '1', first.id);
    G = { ...G, currentDestinationStationId: target.id };
    const onConfirm = vi.fn();
    const html = renderToStaticMarkup(
      createElement(MovePanel, {
        G,
        currentPlayerId: '0',
        routeModel: tokyoModel(),
        selectedStationId: target.id,
        onSelect: vi.fn(),
        onConfirm,
      }),
    );
    expect(html).toContain(`aria-label="${target.name} に着いたら"`);
    expect(html).toContain('この出目で到着可');
    expect(html).toContain('物件のある駅');
    expect(html).toContain(`目的地(到着で +${G.currentDestinationReward.toLocaleString()}G)`);
    expect(html).toContain(first.name);
    expect(html).toContain(second.name);
    expect(html).toContain(`${second.price.toLocaleString()}G`);
    expect(html).toContain(`${(second.baseYieldRate * 100).toFixed(1)}%`);
    expect(html).toContain('プレイヤー2');
    expect(html).toContain(second.price <= G.players[0].cash ? '購入可' : '資金不足');
    expect(html).toContain('今の所持金での目安');
    expect(html).toContain(`${target.name}に移動する`);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('移動を確定する前に選んだ店だけの品名と価格が分かる', () => {
    const start = rolledTokyo();
    const shop = start.map.stations.find((s) => s.stationType === 'shop')!;
    const G = { ...start, reachableStationIds: [shop.id] };
    const html = renderToStaticMarkup(
      createElement(MovePanel, {
        G,
        currentPlayerId: '0',
        routeModel: tokyoModel(),
        selectedStationId: shop.id,
        onSelect: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );
    expect(html).toContain('ショップの品揃え');
    for (const { itemId, price } of shop.shopOffers!) {
      expect(html).toContain(sampleItems.find((d) => d.id === itemId)!.name);
      expect(html).toContain(`${price}G`);
    }
    expect(html).not.toContain('トリプルダイス');
  });

  it('物件のない候補は「物件はありません」と明示する', () => {
    const G = rolledTokyo();
    const empty = G.reachableStationIds.find(
      (id) => G.map.stations.find((s) => s.id === id)!.propertyIds.length === 0,
    )!;
    const html = renderToStaticMarkup(
      createElement(MovePanel, {
        G,
        currentPlayerId: '0',
        routeModel: tokyoModel(),
        selectedStationId: empty,
        onSelect: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );
    expect(html).toContain('この駅に物件はありません');
    expect(html).toContain('目的地まで最短');
    expect(html).toContain('この出目では目的地に止まれません');
  });

  it('手番の操作部は選んだ候補の名前で移動を確定するボタンを出す', () => {
    const G = rolledTokyo();
    const html = renderToStaticMarkup(
      createElement(ActionDock, {
        G,
        currentPlayerId: '0',
        phase: 'choose',
        actions: getTurnActions(G, sampleItems),
        propertyActions: getPropertyActions(G),
        rollTiming: rollTiming('full', 1),
        selectedStationName: '神田',
        onRoll: vi.fn(),
        onUseItem: vi.fn(),
        onSkipRoll: vi.fn(),
        onConfirmMove: vi.fn(),
        onEndTurn: vi.fn(),
        onOpenTab: vi.fn(),
        onShowNearDestination: vi.fn(),
        onShowResult: vi.fn(),
      }),
    );
    expect(html).toContain('神田を選んでいます');
    expect(html).toMatch(
      /<button type="button" class="button-primary"[^>]*>.*?神田に移動する<\/button>/,
    );
    expect(html).toContain('一覧で比べる');
    expect(html).toContain('目的地の近くを見る');
  });

  it('統合マスの駅情報は構成する実在駅・駅番号・路線を表示する', () => {
    const scenario = getScenario('tokyo-subway');
    const html = renderToStaticMarkup(
      createElement(StationInfoCard, {
        map: scenario.map,
        model: tokyoModel(),
        stationId: 'C12',
        isDestination: false,
        onClose: vi.fn(),
      }),
    );
    for (const text of [
      '新御茶ノ水',
      '淡路町',
      '小川町',
      'C12',
      'M19',
      'S07',
      '丸ノ内線',
      '千代田線',
      '新宿線',
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('この駅マスにまとめた駅');
  });

  it('東京は路線の凡例(13路線)を持ち、路線ごとの色付きの線・路線記号を描く', () => {
    const tokyoHtml = renderBoard(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    expect(tokyoHtml).toContain('路線 13');
    expect(tokyoHtml.match(/class="route-line"/g)).toHaveLength(13);
    expect(tokyoHtml).toContain('class="route-walks"');
    expect(tokyoHtml.match(/class="route-stub"/g)).toHaveLength(4);
    expect(tokyoHtml).toContain('line-badge--terminus');
    const econHtml = renderBoard(createInitialState(2, { scenarioId: 'econopolis' }));
    expect(econHtml).not.toContain('路線 13');
    expect(econHtml).not.toContain('route-line');
  });
});
