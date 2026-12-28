import type { GameMap, GameState, PlayerId, PropertyId } from '../types';
import { createInitialState } from '../initialState';
import { updatePlayer, updateProperty } from '../rules/helpers';

/** テスト用: 初期状態を作る(既定の初期所持アイテムは持たせない) */
export function setupState(numPlayers = 2): GameState {
  return createInitialState(numPlayers, { startingItemIds: [] });
}

/** テスト用: 購入手続きを経ずに物件を所有させる */
export function giveProperty(
  state: GameState,
  playerId: PlayerId,
  propertyId: PropertyId,
): GameState {
  let next = updateProperty(state, propertyId, (p) => ({ ...p, ownerPlayerId: playerId }));
  next = updatePlayer(next, playerId, (p) => ({
    ...p,
    ownedPropertyIds: [...p.ownedPropertyIds, propertyId],
  }));
  return next;
}

/** テスト用: 一直線の路線 A - B - C - D(A と D は行き止まり) */
export const lineMap: GameMap = {
  id: 'line-map',
  name: 'テスト用直線マップ',
  regions: [{ id: 'r1', name: 'テスト地域' }],
  stations: [
    {
      id: 'A',
      name: 'A駅',
      regionId: 'r1',
      stationType: 'normal',
      position: { x: 0, y: 0 },
      connectedStationIds: ['B'],
      propertyIds: [],
    },
    {
      id: 'B',
      name: 'B駅',
      regionId: 'r1',
      stationType: 'normal',
      position: { x: 100, y: 0 },
      connectedStationIds: ['A', 'C'],
      propertyIds: [],
    },
    {
      id: 'C',
      name: 'C駅',
      regionId: 'r1',
      stationType: 'normal',
      position: { x: 200, y: 0 },
      connectedStationIds: ['B', 'D'],
      propertyIds: [],
    },
    {
      id: 'D',
      name: 'D駅',
      regionId: 'r1',
      stationType: 'normal',
      position: { x: 300, y: 0 },
      connectedStationIds: ['C'],
      propertyIds: [],
    },
  ],
  edges: [
    { id: 'ab', fromStationId: 'A', toStationId: 'B' },
    { id: 'bc', fromStationId: 'B', toStationId: 'C' },
    { id: 'cd', fromStationId: 'C', toStationId: 'D' },
  ],
};

/** テスト用: 駅 ID と接続だけからマップを作る(座標は移動ルールに使わない) */
export function graphMap(ids: string[], pairs: [string, string][]): GameMap {
  return {
    id: 'graph',
    name: 'テスト用マップ',
    regions: [{ id: 'r', name: '地域' }],
    stations: ids.map((id, i) => ({
      id,
      name: id,
      regionId: 'r',
      stationType: 'normal' as const,
      position: { x: i * 10, y: 0 },
      connectedStationIds: [],
      propertyIds: [],
    })),
    edges: pairs.map(([a, b]) => ({ id: `${a}-${b}`, fromStationId: a, toStationId: b })),
  };
}

/** テスト用: 三角形の周回路 A-B-C(一周3歩で出発駅に戻れる) */
export const triangleMap = graphMap(
  ['A', 'B', 'C'],
  [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
  ],
);
