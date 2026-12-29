import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { giveProperty } from '../../game/__tests__/testUtils';
import { sampleEvents } from '../../game/data/events';
import { createInitialState } from '../../game/initialState';
import { chargePlayer } from '../../game/rules/bankruptcy';
import { applyEconomicEvent } from '../../game/rules/economy';
import { updatePlayer } from '../../game/rules/helpers';
import { appraiseProperty, buildHoldings } from '../../game/rules/holdings';
import { advanceMonth, recalculateAllNetWorth } from '../../game/rules/settlement';
import { createTradeOffer } from '../../game/rules/trade';
import { getPropertyActions, getShopActions, getTradeActions } from '../../game/rules/turnActions';
import { sampleItems, shopOffers } from '../../game/sampleData';
import type { EconomicModifier, GameState } from '../../game/types';
import {
  assetBar,
  buyoutPresets,
  describeModifiers,
  expiryLabel,
  parseAmount,
  priceTrend,
} from '../assets/assets';
import { HoldingsPanel } from '../assets/HoldingsPanel';
import { StationProperties } from '../assets/StationProperties';
import { GameBoard, type GameBoardProps } from '../GameBoard';
import { summarizeOwnership } from '../map/markers';
import { MapStage } from '../MapStage';
import { PlayerSummary } from '../PlayerSummary';
import { PropertyList } from '../PropertyList';
import { ShopPanel } from '../ShopPanel';
import { TradePanel } from '../TradePanel';

const BAKERY = 'prop-central-bakery'; // 1200G
const DEPARTMENT = 'prop-central-department'; // 4000G・小売
const HOTEL = 'prop-central-hotel'; // 6000G

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

function slump(G: GameState): GameState {
  const result = applyEconomicEvent(
    G,
    sampleEvents.find((e) => e.id === 'ev-retail-slump')!,
  );
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

function renderBoard(G: GameState): string {
  const moves = new Proxy({}, { get: () => vi.fn() });
  return renderToStaticMarkup(
    createElement(GameBoard, {
      G,
      ctx: { currentPlayer: G.currentPlayerId },
      moves,
      session: { seed: 'assets-seed', startedAt: Date.now() },
      onExitToSetup: vi.fn(),
    } as unknown as GameBoardProps),
  );
}

describe('表示用の計算(components/assets/assets.ts)', () => {
  it('経済イベントの効果をイベントごとの札にし、倍率が 1 の効果は出さない', () => {
    const modifiers: EconomicModifier[] = [
      {
        sourceEventId: 'ev-bayside-boom',
        target: { type: 'region', id: 'bayside' },
        yieldMultiplier: 1.5,
        valueMultiplier: 1,
        expiresAfter: { year: 2, month: 3 },
      },
      {
        sourceEventId: 'ev-retail-slump',
        target: { type: 'category', id: 'retail' },
        yieldMultiplier: 1,
        valueMultiplier: 0.7,
        expiresAfter: null,
      },
      {
        sourceEventId: 'unknown',
        target: { type: 'category', id: 'retail' },
        yieldMultiplier: 1,
        valueMultiplier: 1,
        expiresAfter: null,
      },
    ];
    expect(describeModifiers(modifiers, sampleEvents)).toEqual([
      {
        key: 'ev-bayside-boom-0',
        eventName: 'ベイサイド好況',
        effects: [{ text: '収益 +50%', trend: 'up' }],
        until: '2年目3月まで',
      },
      {
        key: 'ev-retail-slump-1',
        eventName: '小売不況',
        effects: [{ text: '評価額 −30%', trend: 'down' }],
        until: '期限なし',
      },
    ]);
    expect(expiryLabel({ year: 1, month: 12 })).toBe('1年目12月まで');
  });

  it('価格改定の変動は基準価格からの割合で示し、変動がなければ出さない', () => {
    expect(priceTrend({ priceChangeRate: 0, basePrice: 1000 })).toBeNull();
    expect(priceTrend({ priceChangeRate: 0.123, basePrice: 1000 })).toMatchObject({
      trend: 'up',
      text: '▲12.3%',
    });
    expect(priceTrend({ priceChangeRate: -0.08, basePrice: 1000 })).toMatchObject({
      trend: 'down',
      text: '▼8%',
    });
  });

  it('順位表の棒は最大の総資産を 100% として現金と評価額を積み上げる', () => {
    expect(assetBar({ cash: 5000, propertyValue: 5000, accruedIncome: 1000 }, 20000)).toEqual({
      cash: 25,
      property: 25,
      income: 5,
    });
    expect(assetBar({ cash: 0, propertyValue: 0, accruedIncome: 0 }, 0)).toEqual({
      cash: 0,
      property: 0,
      income: 0,
    });
  });

  it('買い取りの提示額の候補は所持金以下だけを出し、同じ額はまとめる', () => {
    expect(buyoutPresets(1000, 5000)).toEqual([
      { label: '評価額', amount: 1000 },
      { label: '+10%', amount: 1100 },
      { label: '+25%', amount: 1300 },
    ]);
    expect(buyoutPresets(1000, 1200).map((p) => p.amount)).toEqual([1000, 1100]);
    expect(buyoutPresets(100, 1000).map((p) => p.amount)).toEqual([100, 200]);
  });

  it('入力欄の金額は空・数でなければ null', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount(' ')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1200')).toBe(1200);
    expect(parseAmount('100.5')).toBe(100.5);
  });

  it('駅の所有状況は所有者ごとの件数と未所有の件数を文字で示す', () => {
    const name = (id: string) => `P${Number(id) + 1}`;
    expect(summarizeOwnership(['1', null, '0', '1'], name)).toBe('P1 1件・P2 2件・未所有1件');
    expect(summarizeOwnership([null, null], name)).toBe('未所有2件');
    expect(summarizeOwnership([], name)).toBe('');
  });
});

describe('物件の購入カード(PropertyList)', () => {
  const arrived = (G: GameState): GameState => ({ ...G, turnStage: 'arrived' });

  function render(G: GameState) {
    return renderToStaticMarkup(
      createElement(PropertyList, {
        G,
        currentPlayerId: '0',
        actions: getPropertyActions(G),
        economicEvents: sampleEvents,
        onBuy: vi.fn(),
        onShowHoldings: vi.fn(),
      }),
    );
  }

  it('購入できます・資金不足・所有中・他人の所有を札と理由の文字で区別し、購入後の現金を示す', () => {
    let G = arrived(createInitialState(2, { startingItemIds: [] }));
    G = giveProperty(G, '1', HOTEL);
    G = giveProperty(G, '0', BAKERY);
    G = updatePlayer(G, '0', (p) => ({ ...p, cash: 3000 }));
    const html = render(recalculateAllNetWorth(G));
    expect(html).toContain('3件のうち未所有 1件');
    // デパート(4000G)は現金 3000G では買えない
    expect(html).toContain('property-card--short');
    expect(html).toContain('>資金不足</span>');
    expect(html).toContain('現金が1,000G足りません');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*?4,000Gで購入/);
    // 自分の物件・他人の物件は購入ボタンを出さず、持ち主を示す
    expect(html).toContain('property-card--ownedBySelf');
    expect(html).toContain('所有中');
    expect(html).toContain('property-card--ownedByOther');
    expect(html).toContain('プレイヤー2 の物件');
    expect(count(html, /class="[^"]*property-buy/g)).toBe(1);

    const rich = render(arrived(createInitialState(2, { startingItemIds: [] })));
    expect(rich).toContain('(今買える 3件)');
    expect(count(rich, /購入できます/g)).toBe(3);
    expect(rich).toContain('購入後の現金 8,800G');
    expect(rich).toContain('年換算収益');
    expect(rich).toContain('振れ幅 ±4%');
    expect(rich).toContain('成長率 +2%');
    expect(rich).toContain('<dt>3月末までの見込み</dt><dd>144G');
    const march = render(
      arrived({ ...createInitialState(2), currentMonth: 3, gameLengthYears: 1 }),
    );
    expect(march).toContain('<dt>3月末までの見込み</dt><dd>12G');
    expect(march).toContain('最終年のため価格改定なし');
  });

  it('到着する前は買えず、その理由を示す', () => {
    const html = render(createInitialState(2, { startingItemIds: [] }));
    expect(count(html, /この駅に到着した手番で購入できます/g)).toBe(3);
    expect(html).not.toContain('property-status--buyable');
    expect(html).not.toContain('>購入できます</span>');
  });

  it('経済イベントで評価額が価格と異なる物件は評価額を別に示し、イベント名・効果・期限を添える', () => {
    const html = render(slump(arrived(createInitialState(2, { startingItemIds: [] }))));
    expect(html).toContain('<dt>評価額</dt><dd class="is-down">2,800G');
    expect(html).toContain('小売不況');
    expect(html).toContain('評価額 −30%');
    expect(html).toContain('1年目9月まで');
    // 価格(購入額)は変わらない
    expect(html).toContain('4,000Gで購入');
  });
});

describe('資産パネル(HoldingsPanel)', () => {
  it('順位・総資産・首位との差と、選んだプレイヤーの保有物件(駅・評価額・3月末までの収益)を出す', () => {
    let G = createInitialState(3, { startingItemIds: [] });
    G = giveProperty(G, '0', HOTEL);
    G = giveProperty(G, '1', DEPARTMENT);
    G = slump(recalculateAllNetWorth(G));
    const onShowStation = vi.fn();
    const html = renderToStaticMarkup(
      createElement(HoldingsPanel, {
        G,
        holdings: buildHoldings(G),
        currentPlayerId: '0',
        selectedPlayerId: '1',
        onSelectPlayer: vi.fn(),
        onShowStation,
        economicEvents: sampleEvents,
      }),
    );
    // 順位の順に並ぶ(1位 プレイヤー1 16,000G → 2位 プレイヤー2 12,800G → 3位 プレイヤー3)
    const order = [...html.matchAll(/class="standing-name">(プレイヤー\d)/g)].map((m) => m[1]);
    expect(order).toEqual(['プレイヤー1', 'プレイヤー2', 'プレイヤー3']);
    expect(html).toContain('16,000G');
    expect(html).toContain('首位まで 3,200G');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('プレイヤー2 の保有物件');
    expect(html).toContain('駅前デパート');
    expect(html).toContain('セントラル');
    expect(html).toContain('<span class="figure-label">評価額</span>2,800G');
    expect(html).toContain('評価額 −30%');
  });
});

describe('盤面の駅情報の物件一覧(StationProperties)', () => {
  it('物件ごとに盤面の玉と同じ順・同じ色で所有者を示し、所有状況を文字でまとめる', () => {
    let G = createInitialState(3, { startingItemIds: [] });
    G = giveProperty(G, '2', BAKERY);
    G = giveProperty(G, '0', HOTEL);
    const html = renderToStaticMarkup(
      createElement(StationProperties, { G, stationId: 'central' }),
    );
    expect(html).toContain('プレイヤー1 1件・プレイヤー3 1件・未所有1件');
    const names = [...html.matchAll(/class="station-props-name">([^<]+)</g)].map((m) => m[1]);
    expect(names).toEqual(['中央ベーカリー', '駅前デパート', 'シティホテル']);
    expect(count(html, /class="owner-pip owner-pip--owned"/g)).toBe(2);
    expect(count(html, /class="owner-pip "/g)).toBe(1);
    expect(html).toContain('未所有');
  });

  it('物件のない駅では何も出さない', () => {
    const G = createInitialState(2);
    expect(
      renderToStaticMarkup(createElement(StationProperties, { G, stationId: 'no-such-station' })),
    ).toBe('');
  });
});

describe('盤面の所有状況', () => {
  it('駅の説明に所有者ごとの件数を添え、保有物件を見ているプレイヤーの駅を輪で囲む', () => {
    let G = createInitialState(2, { startingItemIds: [] });
    G = giveProperty(G, '1', BAKERY);
    const render = (ownerHighlightId: string | null) =>
      renderToStaticMarkup(
        createElement(MapStage, {
          map: G.map,
          scenarioId: G.scenarioId,
          players: G.players,
          properties: G.properties,
          currentPlayerId: '0',
          reachableStationIds: [],
          destinationStationId: G.currentDestinationStationId,
          ownerHighlightId,
        }),
      );
    const html = render('1');
    expect(html).toContain('セントラル(物件3件(プレイヤー2 1件・未所有2件)');
    // 3件のうち1件だけなので破線の輪
    expect(count(html, /class="station-owner-ring is-partial"/g)).toBe(1);
    expect(render(null)).not.toContain('station-owner-ring');
  });
});

describe('ショップ(ShopPanel)', () => {
  it('品ごとに値札・使えるタイミングと、買えない理由(現金不足・所持上限)を出す', () => {
    const base = createInitialState(2, { startingItemIds: ['double-dice'] });
    const G: GameState = {
      ...updatePlayer(base, '0', (p) => ({ ...p, currentStationId: 'mountain-gate', cash: 600 })),
      turnStage: 'arrived',
    };
    const html = renderToStaticMarkup(
      createElement(ShopPanel, {
        G,
        currentPlayerId: '0',
        shop: getShopActions(G, sampleItems, shopOffers),
        onBuy: vi.fn(),
      }),
    );
    expect(html).toContain('あと2個まで持てます(1/3)');
    expect(count(html, /class="price-tag"/g)).toBe(shopOffers.length);
    expect(html).toContain('現金が100G足りません');
    expect(html).toContain('購入後の現金 100G');
    expect(html).toContain('aria-label="使えるタイミング: 振った後"');
  });
});

describe('トレード(TradePanel)', () => {
  const withHotel = () =>
    recalculateAllNetWorth(
      giveProperty(createInitialState(2, { startingItemIds: [] }), '1', HOTEL),
    );
  const render = (G: GameState) =>
    renderToStaticMarkup(
      createElement(TradePanel, {
        G,
        currentPlayerId: G.currentPlayerId,
        trade: getTradeActions(G),
        holdings: buildHoldings(G),
        economicEvents: sampleEvents,
        onCreateOffer: vi.fn(),
        onAccept: vi.fn(),
        onReject: vi.fn(),
      }),
    );

  it('提案のフォームは相手の物件を持ち主ごとに並べ、物件を選ぶまで提案できない理由を出す', () => {
    const html = render(withHotel());
    expect(html).toContain('プレイヤー2 の物件');
    expect(html).toContain('シティホテル');
    expect(html).toContain('6,000G');
    expect(html).toContain('買い取りたい物件を選んでください');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*?提案する/);
    expect(render(createInitialState(2))).toContain(
      '他のプレイヤーが物件を持つと、買い取りを提案できます',
    );
  });

  it('届いた提案は誰が何を渡すか・評価額との比較・期限と、受け取る側の受諾/拒否を出す', () => {
    const offer = createTradeOffer(withHotel(), {
      fromPlayerId: '0',
      toPlayerId: '1',
      offeredCash: 7500,
      requestedCash: 0,
      offeredPropertyIds: [],
      requestedPropertyIds: [HOTEL],
    });
    if (!offer.ok) throw new Error(offer.reason);
    const html = render(offer.state);
    expect(html).toContain('あと3手番有効');
    expect(html).toContain('プレイヤー1 が渡す');
    expect(html).toContain('7,500G');
    expect(html).toContain('プレイヤー2 が渡す');
    expect(html).toContain('提示額は物件の評価額 6,000G の <strong>125%</strong>');
    expect(html).toContain('プレイヤー2: 受諾する');
    expect(html).toContain('プレイヤー2: 拒否する');

    // 提案の後で提案者の現金が減ったら、受諾できない理由を出して受諾を押せなくする
    const poorer = updatePlayer(offer.state, '0', (p) => ({ ...p, cash: 1000 }));
    const blocked = render(poorer);
    expect(blocked).toContain('提案した側の現金が、提示額に足りなくなっています');
    expect(blocked).toMatch(/<button[^>]*disabled=""[^>]*>.*?受諾する/);
  });
});

describe('ゲーム画面の資産まわり', () => {
  it('プレイヤー表示は総資産を先に置き、押すと資産を開けるボタンにする', () => {
    const G = createInitialState(2);
    const html = renderToStaticMarkup(
      createElement(PlayerSummary, { G, currentPlayerId: '0', onOpenHoldings: vi.fn() }),
    );
    expect(count(html, /class="player-card-name player-card-open"/g)).toBe(2);
    expect(html.indexOf('<dt>総資産</dt>')).toBeLessThan(html.indexOf('<dt>現金</dt>'));
    expect(html).toContain('rank-badge rank-badge--top');
  });

  it('支払いを保留すると緊急売却の画面に請求・不足・各物件の手取りを表示する', () => {
    const state = giveProperty(createInitialState(2), '0', DEPARTMENT);
    const result = chargePlayer(state, '0', state.players[0].cash + 1, '維持費');
    if (!result.ok) throw new Error(result.reason);
    const html = renderBoard(result.state);
    expect(html).toContain('緊急売却');
    expect(html).toContain('維持費');
    expect(html).toContain('不足 1G');
    expect(html).toContain('2,800G');
    expect(html).toContain('支払い未確定');
    expect(html).toMatch(/disabled=""[^>]*>0件を売却して支払う/);
  });

  it('右のパネルに「資産」のタブを置く', () => {
    const html = renderBoard(createInitialState(2));
    expect(html).toContain('<span class="side-rail-label">資産</span>');
  });

  it('保有物件の評価額の合計は、プレイヤー表示の総資産から現金と未入金収益を引いた額と一致する', () => {
    let G = createInitialState(2, { startingItemIds: [] });
    G = giveProperty(G, '0', DEPARTMENT);
    G = advanceMonth(slump(recalculateAllNetWorth(G)), () => 0.5);
    const [p0] = buildHoldings(G);
    expect(p0.accruedIncome).toBe(33);
    const player = G.players[0];
    expect(p0.propertyValue).toBe(player.netWorth - player.cash - p0.accruedIncome);
    expect(p0.propertyValue).toBe(appraiseProperty(G, DEPARTMENT)!.value);
  });
});
