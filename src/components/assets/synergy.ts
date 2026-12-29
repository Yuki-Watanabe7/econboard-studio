import type { PurchaseSynergyPreview } from '../../game/rules/holdings';
import {
  AREA_SYNERGY_TIERS,
  INDUSTRY_SYNERGY_TIERS,
  MAX_SYNERGY_BONUS,
  synergyName,
  type Synergy,
  type SynergyChange,
  type SynergyKind,
} from '../../game/rules/synergy';
import type { EconomicEvent, GameState, PlayerId } from '../../game/types';
import { categoryStyle } from '../art/categories';

/**
 * 相乗効果の表示用の小さな計算(購入カード・資産パネル・結果の帯で共通)。
 * 成立・不成立・停止の判定と加算率はルール層(rules/synergy.ts)の値をそのまま使い、ここでは言葉にするだけにする。
 */

export const SYNERGY_KIND_LABEL: Record<SynergyKind, string> = { area: '商圏', industry: '産業' };

/** 加算率(0.2 → +20%) */
export function formatBonus(rate: number): string {
  return `+${Math.round(rate * 1000) / 10}%`;
}

/**
 * 状態:
 * - active: 成立して効いている
 * - pending: 段階に届いていない(あといくつで成立するか)
 * - blocked: 商圏で、他のプレイヤーのほうが多くの駅に物件を持っている
 * - suspended: 段階には届いているが、経済イベントの不況で止まっている
 */
export type SynergyState = 'active' | 'pending' | 'blocked' | 'suspended';

export interface SynergyLine {
  key: string;
  kind: SynergyKind;
  kindLabel: string;
  /** 地域名・産業グループ名 */
  name: string;
  /** 数えたもの(例: 「2駅」、「飲食・観光」) */
  countText: string;
  /** 構成(例: 「セントラル・マーケット通り」、「飲食・観光 / 不動産」) */
  members: string;
  state: SynergyState;
  /** 状態の言葉(例: 「+10%」、「あと1駅で +10%」、「プレイヤー2が3駅で上回り不成立」) */
  statusText: string;
  /** 成立していて、さらに上の段階があるときの言葉(例: 「あと1駅で +20%」) */
  nextText: string | null;
  /** 対象になる自分の物件の数 */
  propertyCount: number;
  /** 商圏: 他のプレイヤーの駅の数と、未所有の物件が残る駅の数(例: 「プレイヤー2 2駅 / 空き 1/3駅」) */
  competition: string | null;
}

function playerName(state: GameState, playerId: PlayerId): string {
  return state.players.find((p) => p.id === playerId)?.name ?? playerId;
}

function categoryLabels(categories: readonly string[]): string {
  return categories.map((c) => categoryStyle(c).label).join('・');
}

/** 次の段階までの言い方(例: 「あと1駅で +10%」) */
function nextLabel(synergy: Synergy): string | null {
  if (!synergy.nextTier) return null;
  const unit = synergy.kind === 'area' ? '駅' : '業種';
  return `あと${synergy.nextTier.count - synergy.count}${unit}で ${formatBonus(synergy.nextTier.bonus)}`;
}

/** 相乗効果1件の言い表し */
export function describeSynergy(
  state: GameState,
  synergy: Synergy,
  economicEvents: EconomicEvent[],
): SynergyLine {
  let synergyState: SynergyState;
  let statusText: string;
  if (synergy.tierBonus === 0) {
    synergyState = 'pending';
    statusText = nextLabel(synergy) ?? '成立なし';
  } else if (synergy.kind === 'area' && synergy.rival) {
    synergyState = 'blocked';
    statusText = `${playerName(state, synergy.rival.playerId)}が${synergy.rival.count}駅で上回り不成立`;
  } else if (synergy.suspendedBy.length > 0) {
    synergyState = 'suspended';
    const names = [
      ...new Set(
        synergy.suspendedBy.map(
          (m) => economicEvents.find((e) => e.id === m.sourceEventId)?.name ?? m.sourceEventId,
        ),
      ),
    ];
    statusText = `${names.join('・')}で停止中`;
  } else {
    synergyState = 'active';
    statusText = formatBonus(synergy.bonus);
  }

  if (synergy.kind === 'area') {
    const stationNames = synergy.stationIds.map(
      (id) => state.map.stations.find((s) => s.id === id)?.name ?? id,
    );
    const others = synergy.others.map((o) => `${playerName(state, o.playerId)} ${o.count}駅`);
    return {
      key: `area:${synergy.id}`,
      kind: 'area',
      kindLabel: SYNERGY_KIND_LABEL.area,
      name: synergy.name,
      countText: `${synergy.count}駅`,
      members: stationNames.join('・'),
      state: synergyState,
      statusText,
      nextText: synergyState === 'pending' ? null : nextLabel(synergy),
      propertyCount: synergy.propertyIds.length,
      competition: [...others, `空き ${synergy.stations.open}/${synergy.stations.total}駅`].join(
        ' / ',
      ),
    };
  }
  const missing = synergy.groupCategories.filter((c) => !synergy.categories.includes(c));
  return {
    key: `industry:${synergy.id}`,
    kind: 'industry',
    kindLabel: SYNERGY_KIND_LABEL.industry,
    name: synergy.name,
    countText: categoryLabels(synergy.categories),
    members:
      categoryLabels(synergy.categories) +
      (missing.length > 0 ? ` / 未保有: ${categoryLabels(missing)}` : ''),
    state: synergyState,
    statusText,
    nextText: synergyState === 'pending' ? null : nextLabel(synergy),
    propertyCount: synergy.propertyIds.length,
    competition: null,
  };
}

/** 段階の変化の言い表し(例: 「プレイヤー1の商圏「ミッドタウン」+10% → +20%」) */
export function describeSynergyChange(
  state: GameState,
  change: SynergyChange,
  withPlayer = true,
): { text: string; trend: 'up' | 'down' } {
  const label = `${SYNERGY_KIND_LABEL[change.kind]}「${synergyName(state, change.kind, change.id)}」`;
  const who = withPlayer ? `${playerName(state, change.playerId)}の` : '';
  let result: string;
  if (change.after === 0) result = '不成立';
  else if (change.before === 0) result = `成立 ${formatBonus(change.after)}`;
  else result = `${formatBonus(change.before)} → ${formatBonus(change.after)}`;
  const suspended = change.suspended && change.after > 0 ? '(不況で停止中)' : '';
  return {
    text: `${who}${label}${result}${suspended}`,
    trend: change.after > change.before ? 'up' : 'down',
  };
}

/** 購入カードに出す相乗効果のまとめ */
export interface PurchaseSynergySummary {
  /** 購入後にこの物件に効く加算(0 なら null) */
  bonusText: string | null;
  /** この物件の商圏・産業の、購入後の状態 */
  lines: SynergyLine[];
  /** 自分の段階の変化(例: 「商圏「ミッドタウン」+10% → +20%」) */
  changes: { text: string; trend: 'up' | 'down' }[];
  /** 他のプレイヤーへの影響(例: 「プレイヤー2の商圏「ミッドタウン」不成立(年 −29G)」) */
  rivals: { text: string; trend: 'up' | 'down' }[];
}

export function summarizePurchaseSynergy(
  state: GameState,
  preview: PurchaseSynergyPreview,
  economicEvents: EconomicEvent[],
): PurchaseSynergySummary {
  const lines = [preview.area, preview.industry]
    .filter((s): s is Synergy => s !== null)
    .map((s) => describeSynergy(state, s, economicEvents));
  return {
    bonusText: preview.bonus > 0 ? formatBonus(preview.bonus) : null,
    lines,
    changes: preview.changes.map((c) => describeSynergyChange(state, c, false)),
    rivals: preview.rivalChanges.map((c) => {
      const described = describeSynergyChange(state, c);
      const amount = preview.rivalIncomeChanges.find((r) => r.playerId === c.playerId)?.amount;
      return amount
        ? {
            ...described,
            text: `${described.text}(年 ${amount > 0 ? '+' : '−'}${Math.abs(amount).toLocaleString()}G)`,
          }
        : described;
    }),
  };
}

/** 段階の表(相乗効果のしくみの説明に使う。例: 「2駅 +10% / 3駅以上 +20%」) */
export function tierText(kind: SynergyKind): string {
  const tiers = kind === 'area' ? AREA_SYNERGY_TIERS : INDUSTRY_SYNERGY_TIERS;
  const unit = kind === 'area' ? '駅' : '業種';
  return tiers
    .map(
      (t, i) =>
        `${t.count}${unit}${i === tiers.length - 1 && kind === 'area' ? '以上' : ''} ${formatBonus(t.bonus)}`,
    )
    .join(' / ');
}

export const MAX_SYNERGY_TEXT = formatBonus(MAX_SYNERGY_BONUS);
