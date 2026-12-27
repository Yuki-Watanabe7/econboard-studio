import type { GameLogType, StationType } from '../game/types';
import type { IconName } from './Icon';

/**
 * プレイヤーの表示色(playerID '0'〜'3' に対応)。
 * 明るい盤面と濃い操作パネルの両方で見分けられる彩度にしている。
 */
export const PLAYER_COLORS = ['#e5484d', '#3e7bfa', '#2a9d68', '#f0a81c'];

/** エコノポリスの地域色(盤面背景の街の広がりに使う) */
export const REGION_COLORS: Record<string, string> = {
  midtown: '#6f86c4',
  bayside: '#3fa7a0',
  highland: '#c08a4e',
};

export const CATEGORY_LABELS: Record<string, string> = {
  food: '飲食',
  tourism: '観光',
  industry: '工業',
  retail: '小売',
  tech: 'テック',
};

/** 駅マス種別の表示(盤面のマーク・凡例で共通)。normal は印を付けない */
export const STATION_TYPE_STYLES: Record<
  Exclude<StationType, 'normal'>,
  { label: string; glyph: string; color: string; description: string }
> = {
  event: {
    label: '経済イベント',
    glyph: '!',
    color: '#e0a106',
    description: '到着すると経済ニュースが発生',
  },
  cashEvent: {
    label: '所持金イベント',
    glyph: 'G',
    color: '#10a191',
    description: '到着すると現金が増減',
  },
  item: {
    label: 'アイテム',
    glyph: '?',
    color: '#7c5cdb',
    description: '到着するとアイテムを入手',
  },
  shop: {
    label: 'ショップ',
    glyph: 'S',
    color: '#d6457f',
    description: '現金でアイテムを購入',
  },
};

/** ログ種別ごとのアイコン(ヘッダーの最新ニュース・ログ一覧) */
export const LOG_ICONS: Record<GameLogType, IconName> = {
  system: 'news',
  move: 'train',
  purchase: 'building',
  settlement: 'coin',
  trade: 'exchange',
  economy: 'news',
  destination: 'flag',
  cashEvent: 'coin',
  item: 'bag',
};

export function playerColor(playerId: string): string {
  return PLAYER_COLORS[Number(playerId) % PLAYER_COLORS.length];
}

/** 金額表示(例: 12,300G) */
export function formatMoney(amount: number): string {
  return `${amount.toLocaleString()}G`;
}

/** 率の表示(例: 0.065 → 6.5%) */
export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}
