import { handleUseItem } from '../../game/rules/items';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../../game/initialState';
import { applyDiceRoll } from '../../game/rules/movement';
import { finalizeGame } from '../../game/rules/settlement';
import { getPropertyActions, getTurnActions } from '../../game/rules/turnActions';
import { sampleItems } from '../../game/sampleData';
import type { GameState } from '../../game/types';
import { ActionDock } from '../ActionDock';
import { GameBoard, type GameBoardProps } from '../GameBoard';
import { ItemPanel } from '../ItemPanel';
import { Die } from '../turn/Die';
import { DiceTray } from '../turn/DiceTray';
import {
  FACE_PLACEMENTS,
  dieRestPose,
  dieSpinPose,
  formatDiceResult,
  poseTransform,
  resolveMotionLevel,
  rollTiming,
  turnBannerMs,
  type DiePose,
} from '../turn/motion';
import { TURN_STEPS, turnPhase, turnStepIndex, type TurnPhase } from '../turn/phase';

// --- 3D の回転(CSS の rotateX/Y/Z と同じ定義。y 軸は下向き) ---
type Vec = [number, number, number];
const rad = (deg: number) => (deg * Math.PI) / 180;
function rotX(v: Vec, deg: number): Vec {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}
function rotY(v: Vec, deg: number): Vec {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
}
function rotZ(v: Vec, deg: number): Vec {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}
/** poseTransform の「rotateX rotateY rotateZ」をベクトルに掛ける(右の関数から順に効く) */
function applyPose(v: Vec, pose: DiePose): Vec {
  return rotX(rotY(rotZ(v, pose.z), pose.y), pose.x);
}
/** 面 face の外向きの向きが、立方体の向き pose のときにどちらを向くか */
function faceNormal(face: number, pose: DiePose): Vec {
  return applyPose(applyPose([0, 0, 1], FACE_PLACEMENTS[face]), pose).map(
    (n) => Math.round(n * 1e6) / 1e6 + 0,
  ) as Vec;
}

function count(html: string, pattern: RegExp): number {
  return html.match(pattern)?.length ?? 0;
}

function rolled(G: GameState, diceCount: number, random: () => number): GameState {
  const result = applyDiceRoll(G, G.currentPlayerId, diceCount, random);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** 決まった出目を順に返す乱数(出目 n → (n - 1) / 6) */
function fixedDice(...values: number[]): () => number {
  let i = 0;
  return () => (values[i++ % values.length] - 1) / 6 + 0.01;
}

function renderDock(
  G: GameState,
  phase: TurnPhase,
  props: Partial<Parameters<typeof ActionDock>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(ActionDock, {
      G,
      currentPlayerId: G.currentPlayerId,
      phase,
      actions: getTurnActions(G, sampleItems),
      propertyActions: getPropertyActions(G),
      rollTiming: rollTiming('full', Math.max(1, G.lastDiceRolls.length)),
      onRoll: vi.fn(),
      onUseItem: vi.fn(),
      onSkipRoll: vi.fn(),
      onConfirmMove: vi.fn(),
      onEndTurn: vi.fn(),
      onOpenTab: vi.fn(),
      onShowNearDestination: vi.fn(),
      onShowResult: vi.fn(),
      ...props,
    }),
  );
}

function renderBoard(G: GameState): string {
  const moves = new Proxy({}, { get: () => vi.fn() });
  return renderToStaticMarkup(
    createElement(GameBoard, {
      G,
      ctx: { currentPlayer: G.currentPlayerId },
      moves,
      session: { seed: 'turn-flow', startedAt: Date.now() },
      onExitToSetup: vi.fn(),
    } as unknown as GameBoardProps),
  );
}

describe('演出の設定と長さ', () => {
  it('保存した設定を使い、未設定なら OS の「視差効果を減らす」に合わせる', () => {
    expect(resolveMotionLevel('short', true)).toBe('short');
    expect(resolveMotionLevel('full', true)).toBe('full');
    expect(resolveMotionLevel(null, false)).toBe('full');
    expect(resolveMotionLevel(null, true)).toBe('off');
    expect(resolveMotionLevel('unknown', false)).toBe('full');
  });

  it('サイコロは数が増えるほど1個ずつ遅れて止まり、短めは半分ほど、なしは転がさない', () => {
    expect(rollTiming('full', 1)).toEqual({ rollMs: 900, staggerMs: 140, totalMs: 900 });
    expect(rollTiming('full', 3).totalMs).toBe(900 + 140 * 2);
    expect(rollTiming('short', 2).totalMs).toBeLessThan(rollTiming('full', 2).totalMs / 2 + 1);
    expect(rollTiming('off', 3).totalMs).toBe(0);
    expect(turnBannerMs('full')).toBeGreaterThan(turnBannerMs('short'));
    expect(turnBannerMs('off')).toBe(0);
  });
});

describe('サイコロの向き', () => {
  it('静止したサイコロは、出目の面が正面(手前)を向く', () => {
    for (let value = 1; value <= 6; value += 1) {
      expect(faceNormal(value, dieRestPose(value))).toEqual([0, 0, 1]);
    }
  });

  it('向かい合う面の和は7', () => {
    for (let value = 1; value <= 6; value += 1) {
      expect(faceNormal(7 - value, dieRestPose(value))).toEqual([0, 0, -1]);
    }
  });

  it('転がり始めは出目の面が正面になく、止まるまでに少なくとも1回転以上する。何個目かで回り方が変わる', () => {
    for (let value = 1; value <= 6; value += 1) {
      for (let index = 0; index < 3; index += 1) {
        const spin = dieSpinPose(value, index);
        const rest = dieRestPose(value);
        expect(faceNormal(value, spin)).not.toEqual([0, 0, 1]);
        expect(Math.abs(spin.x - rest.x)).toBeGreaterThanOrEqual(360);
        expect(Math.abs(spin.y - rest.y)).toBeGreaterThanOrEqual(360);
      }
      expect(dieSpinPose(value, 0)).not.toEqual(dieSpinPose(value, 1));
    }
  });

  it('向きは乱数を使わず、同じ出目なら同じ動きになる', () => {
    expect(dieSpinPose(4, 1)).toEqual(dieSpinPose(4, 1));
    expect(poseTransform({ x: 1, y: -2, z: 3 })).toBe('rotateX(1deg) rotateY(-2deg) rotateZ(3deg)');
  });

  it('出目の式は複数なら内訳と合計、1個ならその目だけ', () => {
    expect(formatDiceResult([3, 5])).toBe('3 + 5 = 8');
    expect(formatDiceResult([1, 2, 6])).toBe('1 + 2 + 6 = 9');
    expect(formatDiceResult([4])).toBe('4');
    expect(formatDiceResult([])).toBe('');
  });
});

describe('サイコロの表示', () => {
  it('転がっている間は立方体の6面に1〜6の目(計21個)を描き、止まったら出目の面だけを平らに描く', () => {
    const rolling = renderToStaticMarkup(
      createElement(Die, { value: 3, rolling: true, timing: rollTiming('full', 1) }),
    );
    expect(count(rolling, /class="die-face die-face--\d"/g)).toBe(6);
    expect(count(rolling, /class="die-pip( die-pip--one)?"/g)).toBe(21);
    expect(rolling).toContain(`--die-rest:${poseTransform(dieRestPose(3))}`);
    expect(rolling).toContain('aria-label="転がっているサイコロ"');

    // 止まった後は立体にしない(上の面が出目に見える誤解を避ける)
    const settled = renderToStaticMarkup(createElement(Die, { value: 3 }));
    expect(settled).toContain('<svg class="dice-face"');
    expect(count(settled, /class="dice-pip"/g)).toBe(3);
    expect(settled).not.toContain('die-face');
    expect(settled).not.toContain('die--rolling');
    expect(settled).toContain('aria-label="出目 3"');
    const one = renderToStaticMarkup(createElement(Die, { value: 1 }));
    expect(count(one, /class="dice-pip dice-pip--one"/g)).toBe(1);
  });

  it('転がっている間は合計を伏せてスキップを出し、止まったら内訳と合計を出す', () => {
    const timing = rollTiming('full', 2);
    const rolling = renderToStaticMarkup(
      createElement(DiceTray, {
        rolls: [3, 5],
        rollKey: 1,
        rolling: true,
        timing,
        onSkip: vi.fn(),
      }),
    );
    expect(count(rolling, /class="die die--rolling"/g)).toBe(2);
    expect(rolling).toContain('aria-label="サイコロを振っています"');
    expect(rolling).toContain('class="dice-result-pending"');
    expect(rolling).not.toContain('dice-total');
    expect(rolling).toContain('スキップ');
    // 2個目は遅れて止まる
    expect(rolling).toContain('--die-delay:140ms');

    const settled = renderToStaticMarkup(
      createElement(DiceTray, { rolls: [3, 5], rollKey: 1, rolling: false, timing }),
    );
    expect(settled).not.toContain('die--rolling');
    expect(count(settled, /<svg class="dice-face"/g)).toBe(2);
    expect(settled).toContain('aria-label="サイコロの出目 3 + 5 = 8"');
    expect(settled).toContain('<span class="dice-result-label">合計</span>');
    expect(settled).toContain('<span class="dice-total">8</span>');
    expect(settled).toContain('<span class="dice-breakdown">3 + 5</span>');
    expect(settled).not.toContain('スキップ');
  });

  it('1個なら「出目」と目を出し、振る前は空の枠を出す', () => {
    const timing = rollTiming('full', 1);
    const one = renderToStaticMarkup(
      createElement(DiceTray, { rolls: [6], rollKey: 1, rolling: false, timing }),
    );
    expect(one).toContain('<span class="dice-result-label">出目</span>');
    expect(one).not.toContain('dice-breakdown');
    const empty = renderToStaticMarkup(
      createElement(DiceTray, { rolls: [], rollKey: 0, rolling: false, timing }),
    );
    expect(empty).toContain('class="die-slot"');
    expect(empty).toContain('まだ振っていない');
  });
});

describe('手番の段階', () => {
  it('ゲーム層の段階に「転がっている最中」を加えて、手番の流れの位置を決める', () => {
    expect(turnPhase({ gameOver: false, turnStage: 'idle' }, false)).toBe('start');
    expect(turnPhase({ gameOver: false, turnStage: 'awaitingDestination' }, true)).toBe('rolling');
    expect(turnPhase({ gameOver: false, turnStage: 'awaitingDestination' }, false)).toBe('choose');
    expect(turnPhase({ gameOver: false, turnStage: 'arrived' }, false)).toBe('arrived');
    expect(turnPhase({ gameOver: true, turnStage: 'idle' }, false)).toBe('over');
    expect(TURN_STEPS.map((s) => s.label)).toEqual([
      '手番開始',
      'サイコロ',
      '行き先',
      '移動',
      '到着後',
      '手番終了',
    ]);
    expect(turnStepIndex('choose')).toBe(2);
    expect(turnStepIndex('moving')).toBe(3);
    expect(turnStepIndex('over')).toBe(-1);
  });

  it('移動の演出の最中は、到着していても「移動」として到着後の操作を待たせる', () => {
    expect(turnPhase({ gameOver: false, turnStage: 'arrived' }, false, true)).toBe('moving');
    // 到着の効果でゲームが終わっても、駒が着くまでは移動中として見せる
    expect(turnPhase({ gameOver: true, turnStage: 'arrived' }, false, true)).toBe('moving');
    expect(turnPhase({ gameOver: false, turnStage: 'arrived' }, false, false)).toBe('arrived');
  });
});

describe('手番の操作部', () => {
  const withItems = () =>
    createInitialState(2, { startingItemIds: ['double-dice', 'grant-cash-small', 'reroll-dice'] });

  it('手番開始: サイコロを振るを主な操作にし、サイコロ系のアイテムは「振る」の別の選択肢として並べる', () => {
    const html = renderDock(withItems(), 'start');
    expect(html).toMatch(
      /<button type="button" class="button-primary"[^>]*>.*?サイコロを振る<\/button>/,
    );
    expect(html).toContain('ダブルダイスで振る(2個)');
    expect(html).toContain('臨時収入の書類を使う');
    // 今は使えない振り直しは、アイテムのパネルへの入口にまとめる
    expect(html).not.toContain('で振り直す');
    expect(html).toContain('ほかのアイテム 1');
    // ターン終了は押せない理由を添えて無効にする
    expect(html).toContain(
      'class="button-quiet" disabled="" title="サイコロを振って移動してから、ターンを終了できます"',
    );
    expect(html).toMatch(
      /<p class="action-dock-hint"><svg[^>]*>.*?<\/svg>サイコロを振って移動してから、ターンを終了できます<\/p>/,
    );
    expect(html).toContain('<li class="is-current" aria-current="step">手番開始</li>');
    expect(html).toContain('class="die-slot"');
  });

  it('転がっている間: 出目・候補を伏せ、スキップだけを押せるようにする', () => {
    const G = rolled(withItems(), 2, fixedDice(3, 5));
    const html = renderDock(G, 'rolling');
    expect(count(html, /class="die die--rolling"/g)).toBe(2);
    expect(html).toContain('サイコロを振っています…');
    expect(html).toContain('スキップ');
    expect(html).not.toContain('で行ける駅');
    expect(html).not.toContain('一覧で比べる');
    expect(html).not.toContain('で振り直す');
    expect(html).not.toContain('サイコロを振る<');
    expect(html).toContain('<li class="is-current" aria-current="step">サイコロ</li>');
  });

  it('行き先選択: 出目の合計と内訳を出し、候補の一覧・盤面への切り替えと振り直しを並べる', () => {
    const G = rolled(withItems(), 2, fixedDice(3, 5));
    const html = renderDock(G, 'choose');
    expect(html).toContain('<span class="dice-total">8</span>');
    expect(html).toContain('3 + 5');
    expect(html).toContain(`出目 8 で行ける駅は ${G.reachableStationIds.length}駅です。`);
    expect(html).toContain('一覧で比べる');
    expect(html).toContain('目的地の近くを見る');
    expect(html).toContain('サイコロの振り直しで振り直す');
    expect(html).toMatch(
      /<p class="action-dock-hint"><svg[^>]*>.*?<\/svg>盤面の青い輪か一覧から行き先を選ぶと、移動できます<\/p>/,
    );
  });

  it('到着後: ターン終了を主な操作にし、物件・ショップへの入口を出す', () => {
    const G0 = createInitialState(2, { scenarioId: 'tokyo-subway', startingItemIds: [] });
    const station = G0.map.stations.find((s) => s.propertyIds.length > 0)!;
    const G: GameState = {
      ...G0,
      turnStage: 'arrived',
      lastDiceRoll: 4,
      lastDiceRolls: [4],
      players: G0.players.map((p) => (p.id === '0' ? { ...p, currentStationId: station.id } : p)),
    };
    const html = renderDock(G, 'arrived');
    expect(html).toMatch(/<button type="button" class="button-primary"[^>]*>ターン終了/);
    expect(html).toContain(`${station.name}に到着しました。物件を買うなら今のうちに。`);
    expect(html).toContain('この駅の物件');
    expect(html).toContain(`<span class="chip-count">買える ${station.propertyIds.length}</span>`);
    expect(html).not.toContain('action-dock-hint');
    expect(html).toContain('<li class="is-current" aria-current="step">到着後</li>');

    // 現金が足りなければ「買える」ではなく未所有の件数を控えめに出し、物件を買うよう促さない
    const poor: GameState = {
      ...G,
      players: G.players.map((p) => (p.id === '0' ? { ...p, cash: 0 } : p)),
    };
    const poorHtml = renderDock(poor, 'arrived');
    expect(poorHtml).not.toContain('物件を買うなら今のうちに');
    expect(poorHtml).toContain(
      `<span class="chip-count chip-count--muted">未所有 ${station.propertyIds.length}</span>`,
    );
  });

  it('取引の提案が届いていれば、操作部からトレードのパネルを開ける(移動中は出さない)', () => {
    const G0 = createInitialState(2, { startingItemIds: [] });
    const pendingTrade = { fromName: 'プレイヤー1', toName: 'プレイヤー2' };
    const html = renderDock(G0, 'start', { pendingTrade });
    expect(html).toContain('取引の提案 プレイヤー1→プレイヤー2');
    expect(renderDock(G0, 'moving', { pendingTrade })).not.toContain('取引の提案');
  });

  it('移動中: スキップだけを押せ、残りの駅数を目盛りで示し、ターン終了・アイテムは到着まで待たせる', () => {
    const G0 = withItems();
    const G: GameState = { ...G0, turnStage: 'arrived', lastDiceRoll: 5, lastDiceRolls: [5] };
    const html = renderDock(G, 'moving', {
      travel: { toStationName: 'ハーバー', steps: 5, step: 2 },
    });
    expect(html).toContain('ハーバーへ移動しています。途中の駅では何も起きません。');
    expect(html).toMatch(/<button type="button" class="button-quiet">スキップ<svg/);
    expect(html).toContain(
      'class="button-quiet" disabled="" title="到着してから、ターンを終了できます"',
    );
    expect(html).toContain('「スキップ」を押すと、すぐに到着します');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="2"');
    expect(html).toContain('aria-valuemax="5"');
    expect(count(html, /<span class="is-done"><\/span>/g)).toBe(2);
    expect(html).toContain('あと3駅');
    // アイテム・パネルへの入口は到着するまで出さない
    expect(html).not.toContain('button-chip');
    expect(html).toContain('<li class="is-current" aria-current="step">移動</li>');
  });

  it('段階が替わった直後は主な操作を「準備中」にして、押しても受け付けないことを示す', () => {
    const html = renderDock(withItems(), 'start', { locked: true });
    expect(html).toMatch(
      /<button type="button" class="button-primary is-arming" aria-disabled="true">.*?サイコロを振る/,
    );
    expect(html).toContain('aria-disabled="true"><svg');
  });

  it('ゲーム終了後は結果を見る操作だけを出す', () => {
    const html = renderDock(finalizeGame(createInitialState(2)), 'over');
    expect(html).toContain('結果を見る');
    expect(html).not.toContain('dice-tray');
  });
});

describe('ゲーム画面の手番の流れ', () => {
  it('手番の始まりに、誰の手番かを盤面の上部に知らせ、演出の設定を選べる', () => {
    const html = renderBoard(createInitialState(2, { scenarioId: 'tokyo-subway' }));
    expect(html).toContain('class="turn-banner"');
    expect(html).toContain('<strong class="turn-banner-title">プレイヤー1 の手番</strong>');
    expect(html).toContain('大手町から出発');
    expect(html).toContain('<span class="motion-setting-label">演出</span>');
    for (const label of ['標準', '短め', 'なし']) expect(html).toContain(`>${label}</option>`);
  });

  it('ゲーム終了後は手番の帯を出さない', () => {
    const html = renderBoard(finalizeGame(createInitialState(2)));
    expect(html).not.toContain('turn-banner');
  });

  it('行き先選択中の「移動先」パネルに出目を出し、振り直しをその場で使える', () => {
    const G = rolled(
      createInitialState(2, { scenarioId: 'tokyo-subway', startingItemIds: ['reroll-dice'] }),
      1,
      fixedDice(2),
    );
    const html = renderBoard(G);
    expect(html).toContain('class="move-roll"');
    expect(html).toContain('出目 <strong>2</strong>');
    expect(count(html, /サイコロの振り直しで振り直す/g)).toBe(2); // 操作部と移動先パネル
  });

  it('切符を使うと元の出目を保ち、操作部と移動先に短縮後の歩数を表示する', () => {
    const start = createInitialState(2, { startingItemIds: ['one-less'] });
    const result = applyDiceRoll(start, '0', 1, () => 0.5);
    if (!result.ok) throw new Error(result.reason);
    const before = renderBoard(result.state);
    expect(before).toContain('3歩にする');
    const used = handleUseItem(
      result.state,
      '0',
      start.players[0].inventory[0].instanceId,
      sampleItems,
      () => {
        throw new Error('切符で再抽選');
      },
    );
    if (!used.ok) throw new Error(used.reason);
    const html = renderBoard(used.state);
    expect(html).toContain('移動 <strong>3歩</strong>');
    expect(html).toContain('4 − 1');
    expect(html).toContain('移動 3歩で行ける駅');
    expect(html).not.toContain('3歩にする');
  });

  it('アイテムのパネルは使えるタイミングを手番の流れの中で示し、今使えないものは理由を出す', () => {
    const G = createInitialState(2, { startingItemIds: ['double-dice', 'reroll-dice'] });
    const items = getTurnActions(G, sampleItems).items;
    const html = renderToStaticMarkup(
      createElement(ItemPanel, { G, currentPlayerId: '0', items, onUseItem: vi.fn() }),
    );
    expect(html).toContain('今使える');
    expect(html).toContain('aria-label="使えるタイミング: 振る前"');
    expect(html).toContain('aria-label="使えるタイミング: 振った後"');
    // 今の手番のタイミング(振る前)に印を付ける
    expect(count(html, /class="timing-chip is-usable is-now"/g)).toBe(1);
    expect(count(html, /class="timing-chip is-now"/g)).toBe(1);
    expect(html).toContain('今は使えません — サイコロを振った後、行き先を選ぶ前に使えます');
    expect(count(html, /disabled=""/g)).toBe(1);
    // 所持上限までの空き枠
    expect(count(html, /class="item-slot-empty"/g)).toBe(1);
    // サイコロが転がっている間などはすべて押せなくする
    const disabled = renderToStaticMarkup(
      createElement(ItemPanel, {
        G,
        currentPlayerId: '0',
        items,
        onUseItem: vi.fn(),
        disabled: true,
      }),
    );
    expect(count(disabled, /disabled=""/g)).toBe(2);
  });
});
