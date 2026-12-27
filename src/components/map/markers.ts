import type { Station, StationType } from '../../game/types';
import { STATION_TYPE_STYLES } from '../constants';

/**
 * 駅マークの形。路線色(線)・プレイヤー色(番号入りの駒)と混同しないよう、
 * 駅の種別は「形 + 記号」で表し、色は補助にとどめる。
 * - plain: 物件のない通常駅(小さな白丸)
 * - property: 物件のある駅(白い角丸の四角に建物の印)
 * - event / cashEvent / item / shop: ひし形・硬貨形・六角形・家形
 */
export type MarkerKind = 'plain' | 'property' | Exclude<StationType, 'normal'>;

export function markerKind(station: Pick<Station, 'stationType' | 'propertyIds'>): MarkerKind {
  if (station.stationType !== 'normal') return station.stationType;
  return station.propertyIds.length > 0 ? 'property' : 'plain';
}

/** 駅マークのおおよその半径(倍率 1 のとき)。ラベル位置・選択の輪・当たり判定に使う */
export const MARKER_RADIUS: Record<MarkerKind, number> = {
  plain: 9,
  property: 13,
  event: 15,
  cashEvent: 13,
  item: 14,
  shop: 14,
};

export function markerRadius(station: Pick<Station, 'stationType' | 'propertyIds'>): number {
  return MARKER_RADIUS[markerKind(station)];
}

/** 駅の説明(読み上げ・ツールチップ・一覧の補足)。例: 「物件3件・目的地」「経済イベント」 */
export function describeStation(
  station: Pick<Station, 'stationType' | 'propertyIds'>,
  isDestination: boolean,
): string {
  const parts: string[] = [];
  if (station.stationType !== 'normal') parts.push(STATION_TYPE_STYLES[station.stationType].label);
  parts.push(station.propertyIds.length > 0 ? `物件${station.propertyIds.length}件` : '物件なし');
  if (isDestination) parts.push('目的地');
  return parts.join('・');
}
