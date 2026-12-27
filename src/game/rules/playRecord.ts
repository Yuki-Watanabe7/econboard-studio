import type { GameState, PlayerId } from '../types';

/** 比較試遊の記録項目のうち、ゲーム内で数えられるもの(1プレイヤー分) */
export interface PlayerPlayRecord {
  playerId: PlayerId;
  /** 目的地に到着して報酬を得た回数 */
  destinationArrivals: number;
  /** 物件を購入した回数(トレードでの取得は含めない) */
  propertyPurchases: number;
}

/**
 * ゲームログからプレイヤーごとの目的地到着・物件購入の回数を数える。
 * 目的地到着は playerId 付きの 'destination' ログ(次の目的地の抽選ログは playerId を持たない)、
 * 購入は 'purchase' ログで記録される(rules/destination.ts・rules/property.ts)。
 */
export function summarizePlayRecords(state: GameState): PlayerPlayRecord[] {
  const count = (type: 'destination' | 'purchase', playerId: PlayerId) =>
    state.logs.filter((log) => log.type === type && log.playerId === playerId).length;
  return state.players.map((player) => ({
    playerId: player.id,
    destinationArrivals: count('destination', player.id),
    propertyPurchases: count('purchase', player.id),
  }));
}
