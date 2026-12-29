import { describe, expect, it } from 'vitest';
import { propertyCandidateIds } from '../data/tokyo/scenario';
import { createInitialState, INITIAL_CASH } from '../initialState';
import { resolveDestinationArrival } from '../rules/destination';
import { updatePlayer } from '../rules/helpers';
import { buyProperty } from '../rules/property';
import {
  fluctuatePropertyPrices,
  GROWTH_DRIFT,
  minPropertyPrice,
} from '../rules/propertyValuation';
import { advanceMonth } from '../rules/settlement';
import { getScenario } from '../scenarios';
import { PROPERTY_CATEGORIES, type GameState, type Property, type RuleResult } from '../types';

const scenario = getScenario('tokyo-subway');
const { map, properties } = scenario;
// 6歩(スタートからの最短歩数の中央値)と、上限まで離れた場合の報酬。
const { base, perStep, maxSteps } = scenario.destinationReward;
const typicalReward = base + 6 * perStep;
const maximumReward = base + maxSteps * perStep;
const stationById = new Map(map.stations.map((s) => [s.id, s]));
const wardOf = (p: Property) => stationById.get(p.stationId)!.regionId;
const CENTRAL_WARDS = new Set(['千代田区', '中央区', '港区']);

/** 価格帯。旗艦は初期現金だけでは買えない。 */
function tierOf({ price }: Property) {
  if (price <= 1500) return '小口';
  if (price < 5000) return '中口';
  if (price <= INITIAL_CASH) return '大口';
  return '旗艦';
}

/** 期待年率 = 基礎収益率 + 成長性に応じた年次改定の期待変動率(小数第3位で丸める) */
function expectedReturn(p: Property) {
  return Math.round((p.baseYieldRate + GROWTH_DRIFT[p.growthPotential]) * 1000) / 1000;
}

function mean(values: number[]) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function unwrap(result: RuleResult): GameState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('東京地下鉄パイロットの物件', () => {
  it('物件候補のマスだけに3〜4件を置き、駅の物件一覧と所属駅が一致する', () => {
    const candidates = new Set(propertyCandidateIds);
    expect(properties).toHaveLength(230);
    expect(new Set(properties.map((p) => p.stationId))).toEqual(candidates);
    for (const station of map.stations) {
      const own = properties.filter((p) => p.stationId === station.id).map((p) => p.id);
      expect(station.propertyIds).toEqual(own);
      if (candidates.has(station.id)) {
        expect(own.length).toBeGreaterThanOrEqual(3);
        expect(own.length).toBeLessThanOrEqual(4);
      } else {
        expect(own).toEqual([]);
      }
    }
    // 物件 ID はマス ID で始め、同じ ID・同じ名称を2か所に置かない。
    for (const p of properties) expect(p.id.startsWith(`${p.stationId}-`)).toBe(true);
    expect(new Set(properties.map((p) => p.id)).size).toBe(properties.length);
    expect(new Set(properties.map((p) => p.name)).size).toBe(properties.length);
  });

  it('統合駅群には構成駅ごとではなくマスに1組だけ物件を置く', () => {
    const memberOnly = scenario
      .geography!.stations.filter((s) => s.id !== s.gameStationId)
      .map((s) => s.id);
    expect(memberOnly).toContain('M19');
    expect(properties.filter((p) => memberOnly.includes(p.stationId))).toEqual([]);
    expect(stationById.get('C12')!.propertyIds).toEqual([
      'C12-teishoku',
      'C12-sports',
      'C12-academy',
    ]);
  });

  it('全物件駅で小口とそれより高い物件を選べ、業種・収益率・リスク・成長性も比較できる', () => {
    for (const id of propertyCandidateIds) {
      const choices = properties.filter((p) => p.stationId === id);
      expect(
        choices.some((p) => tierOf(p) === '小口'),
        id,
      ).toBe(true);
      expect(
        choices.some((p) => tierOf(p) !== '小口'),
        id,
      ).toBe(true);
      for (const field of ['category', 'baseYieldRate', 'riskLevel', 'growthPotential'] as const) {
        expect(new Set(choices.map((p) => p[field])).size, id + ' ' + field).toBeGreaterThan(1);
      }
    }
  });

  it('初期所有者はなく、価格・収益率・リスク・成長性が設計の範囲にある', () => {
    for (const p of properties) {
      expect(p.ownerPlayerId).toBeNull();
      expect(p.basePrice).toBe(p.price);
      expect(p.price % 100).toBe(0);
      expect(p.price).toBeGreaterThanOrEqual(500);
      // 最も高い物件も、初期現金に遠距離の目的地報酬3回分を足せば届く。
      expect(p.price).toBeLessThanOrEqual(INITIAL_CASH + 3 * maximumReward);
      expect(p.baseYieldRate).toBeGreaterThanOrEqual(0.08);
      expect(p.baseYieldRate).toBeLessThanOrEqual(0.18);
      // 値動きの大きな物件には、振れ幅を引き受けるだけの成長か収益を持たせる。
      expect(expectedReturn(p), p.id).toBeGreaterThanOrEqual(p.riskLevel === 3 ? 0.15 : 0.12);
      expect(expectedReturn(p)).toBeLessThanOrEqual(0.16);
      expect(p.description.length).toBeGreaterThan(0);
    }
    expect(new Set(properties.map((p) => p.category))).toEqual(new Set(PROPERTY_CATEGORIES));
    expect(new Set(properties.map((p) => p.riskLevel))).toEqual(new Set([1, 2, 3]));
    expect(new Set(properties.map((p) => p.growthPotential))).toEqual(new Set([1, 2, 3]));
  });

  it('安い物件から始める道と、資金をためて高額物件を買う道がある', () => {
    const tiers = ['小口', '中口', '大口', '旗艦'].map((tier) =>
      properties.filter((p) => tierOf(p) === tier),
    );
    expect(tiers.map((group) => group.length)).toEqual([74, 97, 41, 18]);
    // 価格帯が上がるにつれ平均収益率は下がる。
    const yields = tiers.map((group) => mean(group.map((p) => p.baseYieldRate)));
    for (let i = 1; i < yields.length; i++) expect(yields[i]).toBeLessThan(yields[i - 1]);
  });

  it('文京の教育、都心の金融・不動産、湾岸の物流に複数の投資先がある', () => {
    const count = (category: Property['category'], wards: Set<string>) =>
      properties.filter((p) => p.category === category && wards.has(wardOf(p))).length;
    expect(count('finance', CENTRAL_WARDS)).toBeGreaterThanOrEqual(6);
    expect(count('education', new Set(['文京区']))).toBeGreaterThanOrEqual(4);
    expect(count('logistics', new Set(['江東区', '江戸川区']))).toBeGreaterThanOrEqual(6);
    expect(count('realEstate', CENTRAL_WARDS)).toBeGreaterThanOrEqual(5);
  });

  it('全区に小口があり、都心3区の外でも大口と旗艦を選べる', () => {
    const small = properties.filter((p) => tierOf(p) === '小口');
    const outside = properties.filter((p) => !CENTRAL_WARDS.has(wardOf(p)));
    const propertyWards = new Set(properties.map(wardOf));
    expect(propertyWards).toEqual(new Set(map.regions.map((r) => r.id)));
    expect(propertyWards.size).toBe(21);
    // どの区にも小口の物件があり、標準的な目的地報酬1回分で買える。
    expect(Math.max(...small.map((p) => p.price))).toBeLessThanOrEqual(typicalReward);
    for (const ward of propertyWards) {
      expect(
        small.some((p) => wardOf(p) === ward),
        ward,
      ).toBe(true);
    }
    expect(outside.filter((p) => tierOf(p) === '旗艦')).toHaveLength(7);
    expect(outside.filter((p) => tierOf(p) === '大口')).toHaveLength(28);
  });

  it('都心3区は高額・低利回り、ほかの区は手頃・高利回りに寄り、区ごとに複数の業種がある', () => {
    const central = properties.filter((p) => CENTRAL_WARDS.has(wardOf(p)));
    const others = properties.filter((p) => !CENTRAL_WARDS.has(wardOf(p)));
    expect(mean(central.map((p) => p.price))).toBeGreaterThan(mean(others.map((p) => p.price)));
    expect(mean(central.map((p) => p.baseYieldRate))).toBeLessThan(
      mean(others.map((p) => p.baseYieldRate)),
    );
    for (const ward of new Set(properties.map(wardOf))) {
      const own = properties.filter((p) => wardOf(p) === ward);
      expect(new Set(own.map((p) => p.category)).size, ward).toBeGreaterThanOrEqual(3);
    }
  });

  it('既存の購入・目的地報酬・年次決算・価格改定でそのまま扱える', () => {
    let state = createInitialState(2, { scenarioId: scenario.id, startingItemIds: [] });
    const reward = state.currentDestinationReward;
    for (const id of ['0', '1']) {
      state = updatePlayer(state, id, (p) => ({ ...p, currentStationId: 'G11' }));
    }
    // 旗艦の百貨店は初期現金では買えず、和菓子店はすぐ買える。
    expect(buyProperty(state, '0', 'G11-department')).toMatchObject({ ok: false });
    state = unwrap(buyProperty(state, '1', 'G11-wagashi'));
    // 目的地報酬で資金をためると旗艦にも手が届く。
    state = unwrap(
      resolveDestinationArrival({ ...state, currentDestinationStationId: 'G11' }, '0', () => 0),
    );
    expect(state.players[0].cash).toBe(INITIAL_CASH + reward);
    state = unwrap(buyProperty(state, '0', 'G11-department'));

    state = advanceMonth({ ...state, currentMonth: 3, gameLengthYears: 1 }, () => 0.5);
    expect(state.players[0].cash).toBe(INITIAL_CASH + reward - 11000 + 92);
    expect(state.players[1].cash).toBe(INITIAL_CASH - 1300 + 16);
    expect(state.players[0].netWorth).toBe(state.players[0].cash + 11000);

    for (const random of [() => 0, () => 0.999999]) {
      const revalued = fluctuatePropertyPrices(state, random);
      for (const [i, p] of revalued.properties.entries()) {
        expect(Number.isInteger(p.price)).toBe(true);
        expect(p.price).toBeGreaterThanOrEqual(minPropertyPrice(p));
        expect(p.basePrice).toBe(properties[i].basePrice);
      }
    }
  });
});
