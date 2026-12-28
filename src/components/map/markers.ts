import type { PlayerId, Property, Station, StationType } from '../../game/types';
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

/**
 * 駅の物件の所有状況を文字で表す(盤面の玉の色だけに頼らないため)。
 * 例: 「プレイヤー1 2件・プレイヤー3 1件・未所有1件」。所有者はプレイヤー ID の順、未所有は最後。
 */
export function summarizeOwnership(
  owners: (PlayerId | null)[],
  nameOf: (playerId: PlayerId) => string,
): string {
  const counts = new Map<PlayerId, number>();
  let unowned = 0;
  for (const owner of owners) {
    if (owner === null) unowned += 1;
    else counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  const parts = [...counts]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, count]) => `${nameOf(id)} ${count}件`);
  if (unowned > 0) parts.push(`未所有${unowned}件`);
  return parts.join('・');
}

/**
 * 駅の説明(読み上げ・ツールチップ・一覧の補足)。例: 「物件3件・目的地」「経済イベント」。
 * ownership(summarizeOwnership の結果)を渡すと物件数に所有状況を添える(例: 「物件3件(プレイヤー1 2件・未所有1件)」)
 */
export function describeStation(
  station: Pick<Station, 'stationType' | 'propertyIds'>,
  isDestination: boolean,
  ownership?: string,
): string {
  const parts: string[] = [];
  if (station.stationType !== 'normal') parts.push(STATION_TYPE_STYLES[station.stationType].label);
  parts.push(
    station.propertyIds.length > 0
      ? `物件${station.propertyIds.length}件${ownership ? `(${ownership})` : ''}`
      : '物件なし',
  );
  if (isDestination) parts.push('目的地');
  return parts.join('・');
}

/**
 * 駅の物件駅マークに描く業種。駅にある物件のうち基準価格の合計が最も大きいカテゴリ
 * (その街の主な産業)を選び、同額なら先に現れたカテゴリにする。物件がなければ undefined。
 * 基準価格はゲーム中に変わらないため、価格改定で絵柄が入れ替わることはない。
 */
export function dominantCategory(
  properties: Pick<Property, 'category' | 'basePrice'>[],
): string | undefined {
  const totals = new Map<string, number>();
  for (const property of properties) {
    totals.set(property.category, (totals.get(property.category) ?? 0) + property.basePrice);
  }
  let best: string | undefined;
  for (const [category, total] of totals) {
    if (best === undefined || total > totals.get(best)!) best = category;
  }
  return best;
}
