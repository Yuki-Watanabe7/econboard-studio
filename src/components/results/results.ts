import { REALIZATION_CHANCE } from '../../game/rules/news';
import { appraiseProperty } from '../../game/rules/holdings';
import type {
  CashEvent,
  EconomicEffect,
  EconomicEvent,
  GameLogDetail,
  GameLogEntry,
  GameState,
  ItemDefinition,
  PlayerId,
  SettlementRecord,
  StationId,
  TradeOffer,
} from '../../game/types';
import { categoryStyle } from '../art/categories';
import { describeSynergyChange } from '../assets/synergy';
import { formatMoney } from '../constants';
import type { IconName } from '../Icon';

/**
 * 操作の結果の表示(結果の帯の1行ずつ)を、その操作で増えたログの構造化した結果(GameLogEntry.detail)から組み立てる。
 *
 * 文言の解析やルールの再実行はせず、ルールが結果を確定した時点の値(実際に動いた金額など)だけを使う。
 * 行の並びはログの並び(= ルールの解決順。移動 → 目的地の報酬 → 次の目的地 → 駅の効果)のまま。
 * どれも表示のための純粋関数で、ゲームの状態は変えない。
 */

/** 行の色調(左の帯と絵柄の地色) */
export type ResultTone =
  | 'goal'
  | 'next'
  | 'news'
  | 'gain'
  | 'loss'
  | 'item'
  | 'property'
  | 'trade'
  | 'bankrupt'
  | 'settlement'
  | 'info';

/** 同じ出来事を絵柄・動き・今後の音やキャラクターで共有するための確定済みの表示情報。 */
export type EventSignal = 'up' | 'down' | 'mixed' | 'flat' | 'pending' | 'miss' | 'held';

export function economicSignal(tags: ResultTag[]): 'up' | 'down' | 'mixed' | 'flat' {
  const up = tags.some((t) => t.trend === 'up');
  const down = tags.some((t) => t.trend === 'down');
  if (up && down) return 'mixed';
  return up ? 'up' : down ? 'down' : 'flat';
}

export type ResultArt =
  | { type: 'event'; subject: 'cash' | 'market'; signal: EventSignal; major?: boolean }
  | { type: 'icon'; icon: IconName }
  | { type: 'item'; definition: ItemDefinition }
  | { type: 'category'; category: string }
  | { type: 'piece'; playerId: PlayerId; retired?: boolean };

/** 現金の動き(誰の現金がいくら動いたか。正は収入、負は支払い) */
export interface ResultAmount {
  playerId: PlayerId;
  amount: number;
  /** 何のお金か(報酬・支払い・購入など) */
  label: string;
}

/** 効果・期限などの札。up/down は良い変化・悪い変化の色分けに使う */
export interface ResultTag {
  text: string;
  trend?: 'up' | 'down';
}

/** 経済イベントで対象の物件を持っていたプレイヤーごとの影響 */
type ResultHolding = Extract<GameLogDetail, { kind: 'economicEvent' }>['impacts'][number];

export interface ResultRow {
  /** 元のログの ID(行の見分け・表示済みの範囲に使う) */
  logId: number;
  kind: GameLogDetail['kind'];
  tone: ResultTone;
  art: ResultArt;
  /** 種類の見出し(目的地到着・経済ニュースなど) */
  kicker: string;
  title: string;
  /** 補足(説明・内訳) */
  notes: string[];
  tags: ResultTag[];
  /** 件数・総資産など、現金の合計に含めない変化 */
  metrics?: string[];
  /** 目的地到着と、停止中でない相乗効果の段階上昇を強調する */
  milestone?: 'arrival' | 'expansion';
  settlement?: { previous: SettlementRecord; current: SettlementRecord };
  amounts: ResultAmount[];
  holdings: ResultHolding[];
  /** 盤面で強調する駅(目的地の到着駅・次の目的地) */
  stationId?: StationId;
  /** 主な対象のプレイヤー(盤面の駒を強調する) */
  playerId?: PlayerId;
  /** 次の目的地の行: この行を見せるまで、画面は前の目的地(到着した駅)を目的地として見せ続ける */
  previousDestinationId?: StationId;
}

/** 行を組み立てるのに使う定義(シナリオの経済・所持金イベントとアイテム) */
export interface ResultContext {
  items: ItemDefinition[];
  economicEvents: EconomicEvent[];
  cashEvents: CashEvent[];
}

/** プレイヤーごとの、操作の前後での現金・総資産の変化(変化のあったプレイヤーだけ) */
export interface BalanceChange {
  playerId: PlayerId;
  cash: number;
  netWorth: number;
}

/** 正負の符号付きの金額(例: +2,000G / −1,500G) */
export function formatSignedMoney(amount: number): string {
  if (amount === 0) return formatMoney(0);
  return `${amount > 0 ? '+' : '−'}${formatMoney(Math.abs(amount))}`;
}

/** 倍率を増減の割合で表す(1.5 → +50%、0.7 → −30%) */
export function formatMultiplier(multiplier: number): string {
  const percent = Math.round((multiplier - 1) * 1000) / 10;
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

/** 変動率(0.012 → +1.2%) */
function formatRate(rate: number): string {
  return `${rate >= 0 ? '+' : '−'}${Math.abs(rate * 100).toFixed(1)}%`;
}

/** 前の状態のログより後に増えたログ(1回の操作で増えたもの) */
export function newLogs(before: GameState, after: GameState): GameLogEntry[] {
  const lastId = before.logs.length > 0 ? before.logs[before.logs.length - 1].id : -1;
  return after.logs.filter((log) => log.id > lastId);
}

/** 操作の前後で現金・総資産が変わったプレイヤー(破産で外れたプレイヤーを含む) */
export function diffBalances(before: GameState, after: GameState): BalanceChange[] {
  return after.players.flatMap((player) => {
    const was = before.players.find((p) => p.id === player.id);
    if (!was) return [];
    const cash = player.cash - was.cash;
    const netWorth = player.netWorth - was.netWorth;
    return cash === 0 && netWorth === 0 ? [] : [{ playerId: player.id, cash, netWorth }];
  });
}

function playerName(state: GameState, playerId: PlayerId): string {
  return state.players.find((p) => p.id === playerId)?.name ?? playerId;
}

function stationName(state: GameState, stationId: StationId): string {
  return state.map.stations.find((s) => s.id === stationId)?.name ?? stationId;
}

function propertyName(state: GameState, propertyId: string): string {
  return state.properties.find((p) => p.id === propertyId)?.name ?? propertyId;
}

/** 経済イベントの効果の対象の名前(地域名・業種名) */
function targetLabel(state: GameState, effect: EconomicEffect): string {
  if (effect.target.type === 'region') {
    return state.map.regions.find((r) => r.id === effect.target.id)?.name ?? effect.target.id;
  }
  return categoryStyle(effect.target.id).label;
}

/** 発生時と予兆で、対象・倍率の表記をそろえる。 */
export function effectTags(effects: EconomicEffect[], state?: GameState): ResultTag[] {
  const tags: ResultTag[] = [];
  for (const effect of effects) {
    const target = state ? targetLabel(state, effect) + 'の' : '';
    for (const [label, multiplier] of [
      ['収益', effect.yieldMultiplier],
      ['評価額', effect.valueMultiplier],
    ] as const) {
      if (multiplier === undefined || multiplier === 1) continue;
      tags.push({
        text: `${target}${label} ${formatMultiplier(multiplier)}`,
        trend: multiplier > 1 ? 'up' : 'down',
      });
    }
  }
  return tags;
}

export function economicTags(
  state: GameState,
  event: EconomicEvent,
  expiresAfter: { year: number; month: number } | null,
): ResultTag[] {
  const tags = effectTags(event.effects, state);
  tags.push({
    text:
      expiresAfter === null
        ? '期限なし'
        : `${expiresAfter.year}年目${expiresAfter.month}月まで${
            event.durationMonths !== null ? `(${event.durationMonths}ヶ月)` : ''
          }`,
  });
  return tags;
}

/** トレードで渡したもの(現金・物件)の言い表し */
function describeGoods(state: GameState, cash: number, propertyIds: string[]): string {
  const parts = [
    ...propertyIds.map((id) => propertyName(state, id)),
    ...(cash > 0 ? [formatMoney(cash)] : []),
  ];
  return parts.length > 0 ? parts.join('・') : 'なし';
}

function tradeAmounts(offer: TradeOffer): ResultAmount[] {
  const fromCash = offer.requestedCash - offer.offeredCash;
  return [
    { playerId: offer.fromPlayerId, amount: fromCash, label: '取引' },
    { playerId: offer.toPlayerId, amount: -fromCash, label: '取引' },
  ].filter((a) => a.amount !== 0);
}

function itemEffectNote(definition: ItemDefinition): string {
  switch (definition.effect.type) {
    case 'grantCash':
      return `使うと ${formatMoney(definition.effect.amount)} を受け取れる`;
    case 'multiRoll':
      return `サイコロを${definition.effect.diceCount}個振れる`;
    case 'shortenMove':
    case 'purchaseDiscount':
      return definition.description;
    case 'rerollDice':
      return 'サイコロを振った後に振り直せる';
  }
}

function baseRow(
  log: GameLogEntry,
  kind: GameLogDetail['kind'],
  fields: Pick<ResultRow, 'tone' | 'art' | 'kicker' | 'title'> & Partial<ResultRow>,
): ResultRow {
  return { logId: log.id, kind, notes: [], tags: [], amounts: [], holdings: [], ...fields };
}

/** 支払い・収入の行(イベントに付かない現金の動き) */
function cashRow(log: GameLogEntry, playerId: PlayerId, amounts: ResultAmount[]): ResultRow {
  const total = amounts.reduce((sum, a) => sum + a.amount, 0);
  return baseRow(log, 'cash', {
    tone: total > 0 ? 'gain' : 'loss',
    art: { type: 'icon', icon: 'coin' },
    kicker: total > 0 ? '収入' : '支払い',
    title: log.message,
    amounts,
    playerId,
  });
}

// 売却後の決済など、別の操作の現金はまとめない。帯と履歴で同じ境界を使う。
export function isCashEventSettlement(logs: GameLogEntry[], index: number) {
  const kind = logs[index]?.detail?.kind;
  return (
    (kind === 'cash' || kind === 'paymentHeld') && logs[index - 1]?.detail?.kind === 'cashEvent'
  );
}

/**
 * 1回の操作で増えたログから、結果の行を組み立てる。
 * - 所持金イベントは、続く現金の動き('cash')をその行の金額にまとめる(受け取るのが別のプレイヤーでも同じ行)
 * - ショップの購入は、直前の支払いをその行の金額にまとめる
 * - 年次決算の各プレイヤーの収益は1行にまとめ、続く物件価格の改定もその行に添える
 * - 移動・サイコロ・月の進行など、盤面や操作部が別に見せる結果は行にしない
 */
export function buildResultRows(
  after: GameState,
  logs: GameLogEntry[],
  context: ResultContext,
  changes: BalanceChange[],
): ResultRow[] {
  const rows: ResultRow[] = [];
  /** 次の行にまとめる支払い(ショップの購入) */
  let pendingCash: { log: GameLogEntry; amount: ResultAmount } | null = null;
  const name = (id: PlayerId) => playerName(after, id);
  const flushPendingCash = () => {
    if (!pendingCash) return;
    rows.push(cashRow(pendingCash.log, pendingCash.amount.playerId, [pendingCash.amount]));
    pendingCash = null;
  };
  const push = (row: ResultRow) => {
    if (pendingCash) {
      if (pendingCash.amount.playerId === row.playerId) {
        // 直前の支払いは、この行の購入の代金(ショップ)
        row.amounts = [{ ...pendingCash.amount, label: '購入' }, ...row.amounts];
        pendingCash = null;
      } else {
        flushPendingCash();
      }
    }
    rows.push(row);
  };

  for (const [index, log] of logs.entries()) {
    const detail = log.detail;
    if (!detail) continue;
    const last = rows[rows.length - 1];
    switch (detail.kind) {
      case 'destinationReached': {
        push(
          baseRow(log, detail.kind, {
            milestone: 'arrival',
            tone: 'goal',
            art: { type: 'icon', icon: 'flag' },
            kicker: '目的地到着',
            title: `${name(detail.playerId)}が${stationName(after, detail.stationId)}に到着!`,
            amounts: [{ playerId: detail.playerId, amount: detail.reward, label: '報酬' }],
            stationId: detail.stationId,
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'destinationChanged': {
        const station = after.map.stations.find((s) => s.id === detail.toStationId);
        const region = after.map.regions.find((r) => r.id === station?.regionId);
        push(
          baseRow(log, detail.kind, {
            tone: 'next',
            art: { type: 'icon', icon: 'flag' },
            kicker: '次の目的地',
            title: stationName(after, detail.toStationId),
            notes: [
              `${region ? region.name + '・' : ''}先着で +${formatMoney(detail.reward)}。報酬は抽選時に確定`,
            ],
            stationId: detail.toStationId,
            previousDestinationId: detail.fromStationId,
          }),
        );
        break;
      }
      case 'economicEventSkipped':
      case 'forecastSkipped':
        push(
          baseRow(log, detail.kind, {
            tone: 'info',
            art: { type: 'event', subject: 'market', signal: 'flat' },
            kicker: '経済ニュース',
            title: detail.kind === 'forecastSkipped' ? '今期の新しい予兆なし' : '追加の効果なし',
            notes: ['対象の出来事はすべて発生中'],
          }),
        );
        break;
      case 'forecastMissed':
      case 'forecast': {
        const event = context.economicEvents.find((e) => e.id === detail.eventId);
        if (detail.kind === 'forecastMissed') {
          push(
            baseRow(log, detail.kind, {
              tone: 'info',
              art: { type: 'event', subject: 'market', signal: 'miss' },
              kicker: '予兆外れ · 影響なし',
              title: `「${event?.name ?? detail.eventId}」は発生せず`,
              notes: ['この予兆による物件への影響なし'],
            }),
          );
          break;
        }
        const { due } = detail;
        const tags = event ? effectTags(event.effects, after) : [];
        if (event) {
          tags.push({
            text: event.durationMonths === null ? '期限なし' : `${event.durationMonths}か月間`,
          });
        }
        push(
          baseRow(log, detail.kind, {
            tone: 'news',
            art: { type: 'event', subject: 'market', signal: 'pending' },
            kicker: `予兆 · 未確定 · ${due.year}年目${due.month}月に判定`,
            title: event?.name ?? detail.eventId,
            tags: tags.map(({ text }) => ({ text: `実現時のみ ${text}` })),
            notes: [
              event?.forecastHeadline ?? detail.eventId,
              `判定時の実現率 ${REALIZATION_CHANCE * 100}%。現在の資産・収益への影響なし。`,
            ],
          }),
        );
        break;
      }
      case 'economicEvent': {
        const event = context.economicEvents.find((e) => e.id === detail.eventId);
        const tags = event ? economicTags(after, event, detail.expiresAfter) : [];
        const signal = economicSignal(tags);
        const label = { up: '上昇', down: '下落', mixed: '上昇・下落', flat: '変動なし' } as const;
        const headline =
          detail.forecastResult === 'early'
            ? '予兆が早期に実現'
            : detail.forecastResult
              ? '予兆が実現'
              : '経済ニュース · 発生';
        push(
          baseRow(log, detail.kind, {
            tone: 'news',
            art: {
              type: 'event',
              subject: 'market',
              signal,
              major:
                !!detail.forecastResult ||
                signal === 'mixed' ||
                detail.impacts.some((h) => h.netWorthChange !== 0),
            },
            kicker: `${headline} · ${label[signal]}`,
            title: event?.name ?? detail.eventId,
            notes: event ? [event.description] : [],
            tags,
            holdings: detail.impacts.map((impact) => ({ ...impact })),
          }),
        );
        if (detail.impacts.length === 0) {
          rows[rows.length - 1].notes.push('対象の物件を持っているプレイヤーはいない');
        }
        break;
      }
      case 'cashEvent': {
        flushPendingCash();
        const event = context.cashEvents.find((e) => e.id === detail.eventId);
        const notes = event ? [event.description] : [];
        const effect = event?.effect;
        if (effect?.type === 'paymentPerProperty' && detail.propertyCount !== undefined) {
          notes.push(
            `保有物件${detail.propertyCount}件 × ${formatMoney(effect.amountPerProperty)}`,
          );
        } else if (effect?.type === 'paymentNetWorthRate' && detail.netWorth !== undefined) {
          notes.push(
            `総資産 ${formatMoney(detail.netWorth)} の ${Number((effect.rate * 100).toFixed(2))}%`,
          );
        }
        push(
          baseRow(log, detail.kind, {
            tone: 'info',
            art: { type: 'event', subject: 'cash', signal: 'flat' },
            kicker: '所持金イベント',
            title: event?.name ?? detail.eventId,
            notes,
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'paymentHeld': {
        if (last?.kind === 'cashEvent' && isCashEventSettlement(logs, index)) {
          last.art = { type: 'event', subject: 'cash', signal: 'held', major: true };
          last.kicker = '支払い保留 · 引き落とし前';
          last.tags.push({
            text: `${name(detail.playerId)}の請求額 ${formatMoney(detail.amount)}`,
          });
        }
        break;
      }
      case 'cash': {
        // 支払いは 0G のこともある(保有物件のない維持費など)。正の額だけを収入とする
        const amount: ResultAmount = {
          playerId: detail.playerId,
          amount: detail.amount,
          label: detail.amount > 0 ? '収入' : '支払い',
        };
        if (last?.kind === 'cashEvent' && isCashEventSettlement(logs, index)) {
          const signal = detail.amount > 0 ? 'up' : detail.amount < 0 ? 'down' : 'flat';
          const cashLabel = { up: '所持金増加', down: '所持金減少', flat: '所持金の変化なし' };
          last.art = {
            type: 'event',
            subject: 'cash',
            signal: detail.unpaid ? 'down' : signal,
            major: !!detail.unpaid,
          };
          last.tone = signal === 'up' ? 'gain' : signal === 'down' ? 'loss' : 'info';
          last.kicker = detail.unpaid ? '支払い不足' : cashLabel[signal];
          last.amounts.push(amount);
          if (detail.amount > 0 && detail.playerId !== last.playerId) {
            last.notes.push(`現金が最も少ない${name(detail.playerId)}が受け取った`);
          }
          last.playerId = detail.playerId;
          if (detail.unpaid) {
            last.tags.push({ text: `未払い ${formatMoney(detail.unpaid)}` });
            last.tone = 'bankrupt';
            last.notes.push(`${formatMoney(detail.unpaid)} が足りず、支払いきれなかった`);
          }
        } else {
          flushPendingCash();
          pendingCash = { log, amount };
        }
        break;
      }
      case 'itemGained': {
        const definition = context.items.find((d) => d.id === detail.itemId);
        push(
          baseRow(log, detail.kind, {
            tone: 'item',
            art: definition ? { type: 'item', definition } : { type: 'icon', icon: 'bag' },
            kicker: detail.source === 'shop' ? 'ショップで購入' : 'アイテム入手',
            title: `${name(detail.playerId)}が${definition?.name ?? detail.itemId}を手に入れた`,
            notes: definition ? [itemEffectNote(definition)] : [],
            metrics: ['所持 +1個'],
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'itemBlocked': {
        push(
          baseRow(log, detail.kind, {
            tone: 'info',
            art: { type: 'icon', icon: 'bag' },
            kicker: 'アイテムマス',
            title: `${name(detail.playerId)}は所持上限(${detail.limit}個)のため入手できなかった`,
            notes: ['アイテムを使うと、また入手できる'],
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'itemUsed': {
        const definition = context.items.find((d) => d.id === detail.itemId);
        const effect = definition?.effect;
        push(
          baseRow(log, detail.kind, {
            tone: 'item',
            art: definition ? { type: 'item', definition } : { type: 'icon', icon: 'bag' },
            kicker: 'アイテム使用',
            title: `${name(detail.playerId)}が${definition?.name ?? detail.itemId}を使った`,
            // サイコロ系は出目をサイコロの演出で見せるため、ここでは出目に触れない
            notes:
              effect?.type === 'multiRoll'
                ? [`サイコロを${effect.diceCount}個振る`]
                : effect?.type === 'rerollDice'
                  ? ['サイコロを振り直す']
                  : definition &&
                      (effect?.type === 'shortenMove' || effect?.type === 'purchaseDiscount')
                    ? [itemEffectNote(definition)]
                    : [],
            amounts:
              detail.cash !== undefined
                ? [{ playerId: detail.playerId, amount: detail.cash, label: '受け取り' }]
                : [],
            metrics: ['所持 −1個'],
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'propertiesSold': {
        const { playerId, proceeds, propertyIds, emergency } = detail;
        // 緊急売却の後の請求は別の行。売却分だけの総資産差を手取りと評価額から示す。
        const sold = propertyIds.map((id) => appraiseProperty(after, id));
        const metrics = [`保有 −${propertyIds.length}件`];
        if (sold.every((a) => a !== null)) {
          const value = sold.reduce((sum, a) => sum + a.value, 0);
          metrics.push(`総資産 ${formatSignedMoney(proceeds - value)}`);
        }
        push(
          baseRow(log, detail.kind, {
            tone: 'property',
            art: { type: 'icon', icon: 'building' },
            kicker: emergency ? '緊急売却' : '物件売却',
            title: `${name(playerId)}が物件${propertyIds.length}件を売却`,
            notes: [sold.map((a, i) => a?.property.name ?? propertyIds[i]).join('、')],
            metrics,
            amounts: [{ playerId, amount: proceeds, label: '手取り' }],
            playerId,
          }),
        );
        break;
      }
      case 'propertyBought': {
        const appraisal = appraiseProperty(after, detail.propertyId);
        const property = appraisal?.property;
        const notes: string[] = [];
        if (appraisal) {
          const { station, property } = appraisal;
          notes.push(
            `${station.name}・${categoryStyle(property.category).label} / 3月末までの予想収益 ${formatMoney(appraisal.forecast)}`,
          );
        }
        push(
          baseRow(log, detail.kind, {
            tone: 'property',
            art: property
              ? { type: 'category', category: property.category }
              : { type: 'icon', icon: 'building' },
            metrics: appraisal
              ? ['保有 +1件', `総資産 ${formatSignedMoney(appraisal.value - detail.price)}`]
              : ['保有 +1件'],
            kicker: '物件購入',
            title: `${name(detail.playerId)}が${property?.name ?? detail.propertyId}を購入`,
            notes,
            amounts: [{ playerId: detail.playerId, amount: -detail.price, label: '購入' }],
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'trade': {
        const { offer, status } = detail;
        const from = name(offer.fromPlayerId);
        const to = name(offer.toPlayerId);
        const gave = `${from}から: ${describeGoods(after, offer.offeredCash, offer.offeredPropertyIds)}`;
        const got = `${to}から: ${describeGoods(after, offer.requestedCash, offer.requestedPropertyIds)}`;
        if (status === 'accepted') {
          push(
            baseRow(log, detail.kind, {
              tone: 'trade',
              art: { type: 'icon', icon: 'exchange' },
              kicker: 'トレード成立',
              title: `${from}と${to}の取引が成立`,
              notes: [gave, got],
              amounts: tradeAmounts(offer),
              playerId: offer.toPlayerId,
            }),
          );
        } else if (status === 'proposed') {
          push(
            baseRow(log, detail.kind, {
              tone: 'trade',
              art: { type: 'icon', icon: 'exchange' },
              kicker: 'トレードの提案',
              title: `${from}から${to}へ取引の提案`,
              notes: [gave, got, `${to}は「トレード」のパネルで受けるか断るかを選べる`],
              playerId: offer.fromPlayerId,
            }),
          );
        } else {
          push(
            baseRow(log, detail.kind, {
              tone: 'info',
              art: { type: 'icon', icon: 'exchange' },
              kicker: 'トレード',
              title:
                status === 'rejected'
                  ? `${to}が${from}の提案を断った`
                  : status === 'expired'
                    ? `${from}から${to}への提案は期限切れになった`
                    : `${from}から${to}への提案は無効になった`,
              playerId: status === 'rejected' ? offer.toPlayerId : offer.fromPlayerId,
            }),
          );
        }
        break;
      }
      case 'bankrupt': {
        const count = detail.releasedPropertyIds.length;
        push(
          baseRow(log, detail.kind, {
            tone: 'bankrupt',
            art: { type: 'piece', playerId: detail.playerId, retired: true },
            kicker: '破産',
            title: `${name(detail.playerId)}が破産して脱落`,
            notes: [
              count > 0
                ? `物件${count}件(${detail.releasedPropertyIds.map((id) => propertyName(after, id)).join('・')})を手放し、未所有に戻った`
                : '手放す物件はなかった',
            ],
            playerId: detail.playerId,
          }),
        );
        break;
      }
      case 'propertyIncome': {
        const amount: ResultAmount = {
          playerId: detail.playerId,
          amount: detail.amount,
          label: '入金',
        };
        if (last?.kind === 'propertyIncome') {
          last.amounts.push(amount);
        } else {
          const index = after.settlementHistory.findIndex((s) => s.year === detail.year);
          push(
            baseRow(log, detail.kind, {
              tone: 'settlement',
              settlement:
                index > 0
                  ? {
                      previous: after.settlementHistory[index - 1],
                      current: after.settlementHistory[index],
                    }
                  : undefined,
              art: { type: 'icon', icon: 'coin' },
              kicker: detail.early ? '終了時決算' : `${detail.year}年目3月末の決算`,
              title: '月末ごとに確定した物件収益を現金化',
              amounts: [amount],
            }),
          );
        }
        break;
      }
      case 'priceRevision': {
        const tags: ResultTag[] = [
          { text: `物件価格 上昇${detail.up}件`, trend: 'up' },
          { text: `下落${detail.down}件`, trend: 'down' },
          { text: `平均 ${formatRate(detail.averageRate)}` },
        ];
        if (last?.kind === 'propertyIncome') {
          last.tags.push(...tags);
          last.notes.push('新年度の物件価格が改定された');
        } else {
          push(
            baseRow(log, detail.kind, {
              tone: 'news',
              art: { type: 'icon', icon: 'building' },
              kicker: '物件価格の改定',
              title: '新年度の物件価格が改定された',
              tags,
            }),
          );
        }
        break;
      }
      case 'synergy': {
        // 購入・取引・破産の行に、段階の変わった相乗効果を札として添える
        const tags: ResultTag[] = detail.changes.map((change) =>
          describeSynergyChange(after, change),
        );
        if (
          last &&
          (last.kind === 'propertiesSold' ||
            last.kind === 'propertyBought' ||
            last.kind === 'trade' ||
            last.kind === 'bankrupt')
        ) {
          last.tags.push(...tags);
          if (
            (last.kind === 'propertyBought' || last.kind === 'trade') &&
            detail.changes.some(
              (change) =>
                (last.kind === 'trade' || change.playerId === last.playerId) &&
                change.after > change.before &&
                !change.suspended,
            )
          ) {
            last.milestone = 'expansion';
            last.kicker += '・相乗効果アップ';
          }
        } else {
          push(
            baseRow(log, detail.kind, {
              tone: 'property',
              art: { type: 'icon', icon: 'layers' },
              kicker: '相乗効果',
              title: '商圏・産業の相乗効果が変わった',
              tags,
            }),
          );
        }
        break;
      }
      case 'gameOver': {
        push(
          baseRow(log, detail.kind, {
            tone: 'settlement',
            art: { type: 'icon', icon: 'crown' },
            kicker: 'ゲーム終了',
            title: `優勝 ${detail.winnerPlayerIds.map(name).join('と')}`,
            notes: ['最終結果を表示します'],
          }),
        );
        break;
      }
    }
  }
  flushPendingCash();
  // 収益が0のプレイヤーも決算の対象だが、金額の札は動いた分だけにする
  for (const row of rows) {
    if (row.kind === 'propertyIncome') {
      const paid = row.amounts.filter((a) => a.amount !== 0);
      if (paid.length === 0) row.title = '物件収益の入金なし';
      const worthChanges = changes
        .filter((change) => row.amounts.some((a) => a.playerId === change.playerId))
        .map((change) => `${name(change.playerId)} ${formatSignedMoney(change.netWorth)}`);
      if (worthChanges.length)
        row.notes.unshift(`決算処理による総資産の変化 ${worthChanges.join(' / ')}`);
      row.amounts = paid;
    }
  }
  return rows;
}
