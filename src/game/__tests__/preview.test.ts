import { describe, expect, it } from 'vitest';
import { createInitialState } from '../initialState';
import { DESTINATION_REWARD } from '../rules/destination';
import { updatePlayer } from '../rules/helpers';
import { buildArrivalPreview } from '../rules/preview';
import type { GameState } from '../types';
import { giveProperty, setupState } from './testUtils';

/** central には 1,200G / 4,000G / 6,000G の物件がある(sampleData) */
function withCash(state: GameState, playerId: string, cash: number): GameState {
  return updatePlayer(state, playerId, (p) => ({ ...p, cash }));
}

describe('移動先候補の到着プレビュー', () => {
  it('物件ごとに現在価格・収益率・所有者・今の所持金で買えるかを返す', () => {
    let state = withCash(setupState(2), '0', 4500);
    const central = state.properties.filter((p) => p.stationId === 'central');
    state = giveProperty(state, '1', central[0].id);

    const preview = buildArrivalPreview(state, '0', 'central')!;
    expect(preview.station.id).toBe('central');
    expect(preview.properties.map((p) => p.property.id)).toEqual(central.map((p) => p.id));

    const [owned, cheap, expensive] = preview.properties;
    expect(owned.outlook).toBe('ownedByOther');
    expect(cheap.property.price).toBe(4000);
    expect(cheap.outlook).toBe('affordable');
    expect(expensive.outlook).toBe('short');
    expect(expensive.shortfall).toBe(expensive.property.price - 4500);
    expect(preview.affordableCount).toBe(1);
    expect(preview.unownedCount).toBe(2);
    for (const p of preview.properties) {
      expect(p.effectiveYieldRate).toBeCloseTo(p.property.baseYieldRate);
      expect(p.income).toBe(Math.round(p.property.price * p.property.baseYieldRate));
    }
  });

  it('自分の物件は自分の所有として区別する', () => {
    const state = giveProperty(setupState(2), '0', 'prop-central-bakery');
    const preview = buildArrivalPreview(state, '0', 'central')!;
    expect(preview.properties.find((p) => p.property.id === 'prop-central-bakery')?.outlook).toBe(
      'ownedBySelf',
    );
  });

  it('経済イベントの倍率を収益率・年間収益に反映する', () => {
    const base = setupState(2);
    const station = base.map.stations.find((s) => s.id === 'central')!;
    const state: GameState = {
      ...base,
      economicState: {
        activeModifiers: [
          {
            sourceEventId: 'test',
            target: { type: 'region', id: station.regionId },
            yieldMultiplier: 1.5,
            valueMultiplier: 1,
            expiresAfter: null,
          },
        ],
      },
    };
    const [first] = buildArrivalPreview(state, '0', 'central')!.properties;
    expect(first.effectiveYieldRate).toBeCloseTo(first.property.baseYieldRate * 1.5);
    expect(first.income).toBe(
      Math.round(first.property.price * first.property.baseYieldRate * 1.5),
    );
  });

  it('目的地なら到着報酬を示し、物件のない駅は空の一覧を返す', () => {
    // エコノポリスは全駅に物件があるため、物件のない駅がある東京地下鉄で確かめる
    const base = createInitialState(2, { scenarioId: 'tokyo-subway', startingItemIds: [] });
    const empty = base.map.stations.find((s) => s.propertyIds.length === 0)!;
    const state: GameState = { ...base, currentDestinationStationId: empty.id };
    const preview = buildArrivalPreview(state, '0', empty.id)!;
    expect(preview.isDestination).toBe(true);
    expect(preview.destinationReward).toBe(DESTINATION_REWARD);
    expect(preview.properties).toEqual([]);
    expect(preview.affordableCount).toBe(0);

    const other = buildArrivalPreview(state, '0', 'G09')!;
    expect(other.isDestination).toBe(false);
    expect(other.destinationReward).toBe(0);
  });

  it('状態を変えず、存在しない駅・プレイヤーには null を返す', () => {
    const state = setupState(2);
    const snapshot = JSON.stringify(state);
    buildArrivalPreview(state, '0', 'central');
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(buildArrivalPreview(state, '0', 'no-such-station')).toBeNull();
    expect(buildArrivalPreview(state, '9', 'central')).toBeNull();
  });
});
