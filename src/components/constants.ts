import type { GameLogType, StationType } from '../game/types';
import { pieceStyle, PIECE_STYLES } from './art/pieces';
import type { IconName } from './Icon';

/**
 * プレイヤーの表示色(playerID '0'〜'3' に対応)。駒の車体色(art/pieces.ts)と同じ。
 * 明るい盤面と濃い操作パネルの両方で見分けられる彩度にしている。
 */
export const PLAYER_COLORS = PIECE_STYLES.map((s) => s.color);

/** エコノポリスの地域色(盤面背景の街の広がりに使う) */
export const REGION_COLORS: Record<string, string> = {
  midtown: '#6f86c4',
  bayside: '#3fa7a0',
  highland: '#c08a4e',
};

/**
 * 駅マス種別の表示(盤面のマーク・凡例で共通)。normal は印を付けない。
 * 形とピクトグラムは StationMark.tsx が描く(色は補助)。
 */
export const STATION_TYPE_STYLES: Record<
  Exclude<StationType, 'normal'>,
  { label: string; color: string; description: string }
> = {
  event: {
    label: '経済イベント',
    color: '#e0a106',
    description: '発生中を除く経済イベントを抽選。予兆が早く実現することもあります',
  },
  cashEvent: {
    label: '所持金イベント',
    color: '#10a191',
    description: '到着すると現金が増減',
  },
  item: {
    label: 'アイテム',
    color: '#7c5cdb',
    description: '到着するとアイテムを入手',
  },
  shop: {
    label: 'ショップ',
    color: '#d6457f',
    description: '現金でアイテムを購入',
  },
};

/** ログ種別ごとのアイコン(ヘッダーの最新ニュース・ログ一覧) */
export const LOG_ICONS: Record<GameLogType, IconName> = {
  system: 'news',
  move: 'train',
  purchase: 'building',
  sale: 'coin',
  settlement: 'coin',
  trade: 'exchange',
  economy: 'news',
  destination: 'flag',
  cashEvent: 'coin',
  item: 'bag',
  synergy: 'layers',
};

export function playerColor(playerId: string): string {
  return pieceStyle(playerId).color;
}

/** 金額表示(例: 12,300G) */
export function formatMoney(amount: number): string {
  return `${amount.toLocaleString()}G`;
}

/** 率の表示(例: 0.065 → 6.5%) */
export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}
