import type { PlayerHoldings, PropertyAppraisal } from '../../game/rules/holdings';
import type { EconomicEvent, EconomicModifier } from '../../game/types';
import { formatMultiplier } from '../results/results';

/**
 * 物件・資産・取引の画面で使う表示用の小さな計算。どれも純粋関数で、金額そのものは
 * rules/holdings.ts の内訳(価格・評価額・収益)をそのまま使い、計算し直さない。
 */

/** 経済イベントの期限の言い表し(例: 「2年目9月まで」「期限なし」) */
export function expiryLabel(expiresAfter: { year: number; month: number } | null): string {
  return expiresAfter === null ? '期限なし' : `${expiresAfter.year}年目${expiresAfter.month}月まで`;
}

/** 物件に効いている経済イベント1件(同じイベントの効果は1つにまとめる) */
export interface ModifierNote {
  key: string;
  eventName: string;
  /** 効果(例: 「収益 +50%」「評価額 −30%」)。up は物件の持ち主に良い変化 */
  effects: { text: string; trend: 'up' | 'down' }[];
  /** 期限(例: 「2年目9月まで」) */
  until: string;
}

/**
 * 物件に効いている経済イベントの効果を、イベントごとの札にする。
 * 倍率が 1 の効果(その物件には影響しない側の効果)は出さない。
 */
export function describeModifiers(
  modifiers: EconomicModifier[],
  events: EconomicEvent[],
): ModifierNote[] {
  const notes: ModifierNote[] = [];
  modifiers.forEach((modifier, index) => {
    const until = expiryLabel(modifier.expiresAfter);
    const effects: ModifierNote['effects'] = [];
    for (const [label, multiplier] of [
      ['収益', modifier.yieldMultiplier],
      ['評価額', modifier.valueMultiplier],
    ] as const) {
      if (multiplier === 1) continue;
      effects.push({
        text: `${label} ${formatMultiplier(multiplier)}`,
        trend: multiplier > 1 ? 'up' : 'down',
      });
    }
    if (effects.length === 0) return;
    // 同じイベント(同じ発生)の効果が続いたら1つの札にまとめる
    const last = notes[notes.length - 1];
    const prev = modifiers[index - 1];
    if (
      last &&
      prev &&
      prev.sourceEventId === modifier.sourceEventId &&
      expiryLabel(prev.expiresAfter) === until
    ) {
      last.effects.push(...effects);
      return;
    }
    notes.push({
      key: `${modifier.sourceEventId}-${index}`,
      eventName:
        events.find((e) => e.id === modifier.sourceEventId)?.name ?? modifier.sourceEventId,
      effects,
      until,
    });
  });
  return notes;
}

/** 年次の価格改定による基準価格からの変動(変動がなければ null) */
export function priceTrend(
  appraisal: Pick<PropertyAppraisal, 'priceChangeRate' | 'basePrice'>,
): { trend: 'up' | 'down'; text: string; title: string } | null {
  const rate = appraisal.priceChangeRate;
  const percent = Math.round(rate * 1000) / 10;
  if (percent === 0) return null;
  return {
    trend: percent > 0 ? 'up' : 'down',
    text: `${percent > 0 ? '▲' : '▼'}${Math.abs(percent)}%`,
    title: `価格改定で基準価格 ${appraisal.basePrice.toLocaleString()}G から ${
      percent > 0 ? '+' : '−'
    }${Math.abs(percent)}%`,
  };
}

/** 収益率の表示(0.12 → 12%、0.075 → 7.5%) */
export function formatYield(rate: number): string {
  return `${Math.round(rate * 1000) / 10}%`;
}

/**
 * 順位表の棒の長さ(0〜100%)。いちばん大きい総資産を 100% として、現金・未入金収益・物件の評価額を積み上げる。
 * 総資産が 0 以下の表(全員破産など)では 0 にする。
 */
export function assetBar(
  holdings: Pick<PlayerHoldings, 'cash' | 'propertyValue' | 'accruedIncome'>,
  maxNetWorth: number,
): { cash: number; property: number; income: number } {
  if (maxNetWorth <= 0) return { cash: 0, property: 0, income: 0 };
  const pct = (amount: number) => Math.max(0, Math.min(100, (amount / maxNetWorth) * 100));
  const cash = pct(holdings.cash);
  const income = Math.min(100 - cash, pct(holdings.accruedIncome));
  return { cash, income, property: Math.min(100 - cash - income, pct(holdings.propertyValue)) };
}

/** 買い取りの提示額の刻み(G) */
export const TRADE_STEP = 100;

/**
 * 買い取りの提示額の候補: 評価額ちょうど・評価額 +10%・+25%(+10%以上は 100G 単位に切り上げ)。
 * 所持金を超える候補は出さず、同じ額は1つにまとめる。
 */
export function buyoutPresets(value: number, cash: number): { label: string; amount: number }[] {
  const roundUp = (amount: number) => Math.ceil(amount / TRADE_STEP) * TRADE_STEP;
  const presets = [
    { label: '評価額', amount: value },
    { label: '+10%', amount: roundUp(value * 1.1) },
    { label: '+25%', amount: roundUp(value * 1.25) },
  ];
  const seen = new Set<number>();
  return presets.filter((p) => {
    if (p.amount <= 0 || p.amount > cash || seen.has(p.amount)) return false;
    seen.add(p.amount);
    return true;
  });
}

/**
 * 入力欄の金額を読む。空・数でないものは null(提案のボタンを押せなくし、理由を示す)。
 * 端数は捨てずにそのまま返し、ルールの検査(整数か)に任せる。
 */
export function parseAmount(text: string): number | null {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
