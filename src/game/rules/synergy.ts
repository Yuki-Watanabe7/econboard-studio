import type {
  EconomicModifier,
  GameLogDetail,
  GameState,
  PlayerId,
  Property,
  PropertyCategory,
  PropertyId,
  RegionId,
  Station,
  StationId,
} from '../types';
import { addLog, findPlayer } from './helpers';

/**
 * 商圏・産業の相乗効果(#57)。物件の組み合わせで、その物件の収益率に加算がつく。
 *
 * - 商圏: 同じ地域で、自分の物件がある駅の数を数える(統合した駅群は1マス = 1駅)。
 *   2駅で +10%、3駅以上で +20%。その地域で自分より多くの駅に物件を持つ他のプレイヤーがいると成立しない
 *   (同数なら双方に成立する)。
 * - 産業: 同じ産業グループ(関連する業種のまとまり)で、自分が持つ業種の数を数える。2業種で +10%、3業種で +20%。
 * - 停止: 対象の地域(商圏)、またはグループ内のいずれかの業種(産業)に、収益か評価額を下げる経済イベントが
 *   効いている間は止まる。集中して持つほど、同じ不況で収益と相乗効果を一度に失う。
 * - 上限: 1件の物件に効く加算は合計 +30% まで。
 *
 * 相乗効果は状態に保存せず、その時点の所有と経済イベントから毎回求める。購入・取引・破産で所有者が替われば
 * 次の計算から変わり、月末の収益計上(settlement.ts)・見込み(economy.ts)・画面の表示が同じ関数を使う。
 * 収益率にだけ効き、評価額(総資産に入る額)には効かない。地域・業種・駅 ID だけで判定し、
 * シナリオ固有の駅名には依存しない。
 */

export type SynergyKind = 'area' | 'industry';

/** 数がこの値以上になると加算率 bonus がつく段階 */
export interface SynergyTier {
  count: number;
  bonus: number;
}

/** 商圏の段階(自分の物件がある駅の数)。少ない順 */
export const AREA_SYNERGY_TIERS: readonly SynergyTier[] = [
  { count: 2, bonus: 0.1 },
  { count: 3, bonus: 0.2 },
];

/** 産業の段階(同じグループで持っている業種の数)。少ない順 */
export const INDUSTRY_SYNERGY_TIERS: readonly SynergyTier[] = [
  { count: 2, bonus: 0.1 },
  { count: 3, bonus: 0.2 },
];

/** 1件の物件に効く相乗効果の上限(商圏と産業の合計) */
export const MAX_SYNERGY_BONUS = 0.3;

/** 関連する業種のまとまり。どのシナリオでも業種単位で共通 */
export interface IndustryGroup {
  id: string;
  name: string;
  categories: readonly PropertyCategory[];
}

/**
 * 産業グループ。各業種はちょうど1つのグループに属する(__tests__/synergy.test.ts が確かめる)。
 * 業種を追加したら、ここにも加える。
 */
export const INDUSTRY_GROUPS: readonly IndustryGroup[] = [
  { id: 'supply', name: 'ものづくりと流通', categories: ['industry', 'logistics', 'retail'] },
  { id: 'town', name: 'まちのにぎわい', categories: ['food', 'tourism', 'realEstate'] },
  { id: 'knowledge', name: '知識と金融', categories: ['tech', 'finance', 'education'] },
];

export function industryGroupOf(category: PropertyCategory): IndustryGroup | null {
  return INDUSTRY_GROUPS.find((g) => g.categories.includes(category)) ?? null;
}

/** 物件の組み合わせだけで決まる加算(経済イベントによる停止は含まない) */
export interface SynergyBasis {
  regionId: RegionId;
  /** 商圏の加算率(段階どおり。他のプレイヤーのほうが多くの駅に展開していれば 0) */
  area: number;
  category: PropertyCategory;
  /** 産業の加算率(段階どおり) */
  industry: number;
}

interface SynergyBase {
  /** 地域 ID または産業グループ ID */
  id: string;
  /** 表示名(地域名・グループ名) */
  name: string;
  /** 数えた数(商圏: 物件のある駅の数、産業: 業種の数) */
  count: number;
  /** 段階による加算率(競合・停止を考えない) */
  tierBonus: number;
  /** 次の段階(最上段なら null) */
  nextTier: SynergyTier | null;
  /** 対象になる自分の物件(保有した順) */
  propertyIds: PropertyId[];
  /** 止めている経済イベントの効果(倍率が1未満のもの)。空でなければ停止中 */
  suspendedBy: EconomicModifier[];
  /** 今効いている加算率(上限を掛ける前) */
  bonus: number;
}

/** 商圏(地域)の相乗効果 */
export interface AreaSynergy extends SynergyBase {
  kind: 'area';
  /** 自分の物件がある駅(保有した順) */
  stationIds: StationId[];
  /** その地域に物件を持つ他のプレイヤーと駅の数(多い順。同数はプレイヤーの順) */
  others: { playerId: PlayerId; count: number }[];
  /** 自分より多くの駅に物件を持つプレイヤー(いれば不成立)。最も多い1人 */
  rival: { playerId: PlayerId; count: number } | null;
  /** その地域の物件のある駅の数と、未所有の物件が残る駅の数 */
  stations: { total: number; open: number };
}

/** 産業(産業グループ)の相乗効果 */
export interface IndustrySynergy extends SynergyBase {
  kind: 'industry';
  /** グループの業種(グループの並び) */
  groupCategories: readonly PropertyCategory[];
  /** そのうち自分が持つ業種 */
  categories: PropertyCategory[];
}

export type Synergy = AreaSynergy | IndustrySynergy;

export interface PlayerSynergies {
  playerId: PlayerId;
  /** 物件のある地域ごとの商圏(地域データの順) */
  areas: AreaSynergy[];
  /** 物件のある産業グループごとの産業(INDUSTRY_GROUPS の順) */
  industries: IndustrySynergy[];
  /** 保有物件ごとの組み合わせ */
  basisByProperty: Record<PropertyId, SynergyBasis>;
  /** 保有物件ごとの今効いている加算率(上限込み) */
  bonusByProperty: Record<PropertyId, number>;
}

function tierFor(tiers: readonly SynergyTier[], count: number) {
  let bonus = 0;
  for (const tier of tiers) if (count >= tier.count) bonus = tier.bonus;
  return { bonus, next: tiers.find((t) => t.count > count) ?? null };
}

function isSlump(modifier: EconomicModifier): boolean {
  return modifier.yieldMultiplier < 1 || modifier.valueMultiplier < 1;
}

function regionSlumps(modifiers: EconomicModifier[], regionId: RegionId): EconomicModifier[] {
  return modifiers.filter(
    (m) => m.target.type === 'region' && m.target.id === regionId && isSlump(m),
  );
}

function groupSlumps(modifiers: EconomicModifier[], group: IndustryGroup): EconomicModifier[] {
  return modifiers.filter(
    (m) =>
      m.target.type === 'category' &&
      (group.categories as readonly string[]).includes(m.target.id) &&
      isSlump(m),
  );
}

/** 組み合わせによる加算に、その月の経済イベントによる停止と上限を当てはめる */
export function synergyBonusAt(basis: SynergyBasis, activeModifiers: EconomicModifier[]): number {
  const group = industryGroupOf(basis.category);
  const area = basis.area > 0 && regionSlumps(activeModifiers, basis.regionId).length === 0;
  const industry =
    basis.industry > 0 && !!group && groupSlumps(activeModifiers, group).length === 0;
  return Math.min(MAX_SYNERGY_BONUS, (area ? basis.area : 0) + (industry ? basis.industry : 0));
}

interface OwnedProperty {
  property: Property;
  station: Station;
}

/** 1つの状態から一度だけ作る索引(移動先の候補などで何度も評価しても、物件・駅を線形に探さない) */
interface SynergyIndex {
  /** プレイヤーごとの保有物件(保有した順) */
  owned: Map<PlayerId, OwnedProperty[]>;
  /** プレイヤー → 地域 → 物件のある駅(保有した順) */
  regionCounts: Map<PlayerId, Map<RegionId, StationId[]>>;
  /** 地域 → 物件のある駅の数と、未所有の物件が残る駅の数 */
  regionStations: Map<RegionId, { total: number; open: number }>;
}

function buildIndex(state: GameState): SynergyIndex {
  const properties = new Map(state.properties.map((p) => [p.id, p]));
  const stations = new Map(state.map.stations.map((s) => [s.id, s]));
  const owned = new Map<PlayerId, OwnedProperty[]>();
  const regionCounts = new Map<PlayerId, Map<RegionId, StationId[]>>();
  for (const player of state.players) {
    const list = player.ownedPropertyIds.flatMap((id) => {
      const property = properties.get(id);
      const station = property && stations.get(property.stationId);
      return property && station ? [{ property, station }] : [];
    });
    const byRegion = new Map<RegionId, StationId[]>();
    for (const { station } of list) {
      const ids = byRegion.get(station.regionId) ?? [];
      if (!ids.includes(station.id)) ids.push(station.id);
      byRegion.set(station.regionId, ids);
    }
    owned.set(player.id, list);
    regionCounts.set(player.id, byRegion);
  }
  const openStations = new Set(
    state.properties.filter((p) => p.ownerPlayerId === null).map((p) => p.stationId),
  );
  const regionStations = new Map<RegionId, { total: number; open: number }>();
  for (const station of state.map.stations) {
    if (station.propertyIds.length === 0) continue;
    const entry = regionStations.get(station.regionId) ?? { total: 0, open: 0 };
    entry.total += 1;
    if (openStations.has(station.id)) entry.open += 1;
    regionStations.set(station.regionId, entry);
  }
  return { owned, regionCounts, regionStations };
}

function evaluateWith(state: GameState, playerId: PlayerId, index: SynergyIndex): PlayerSynergies {
  const owned = index.owned.get(playerId) ?? [];
  const modifiers = state.economicState.activeModifiers;
  const mine = index.regionCounts.get(playerId) ?? new Map<RegionId, StationId[]>();

  const areas: AreaSynergy[] = [];
  for (const region of state.map.regions) {
    const stationIds = mine.get(region.id);
    if (!stationIds) continue;
    const count = stationIds.length;
    const { bonus: tierBonus, next } = tierFor(AREA_SYNERGY_TIERS, count);
    const others = state.players
      .filter((p) => p.id !== playerId)
      .map((p) => ({
        playerId: p.id,
        count: index.regionCounts.get(p.id)?.get(region.id)?.length ?? 0,
      }))
      .filter((o) => o.count > 0)
      .sort((a, b) => b.count - a.count);
    const rival = others[0] && others[0].count > count ? others[0] : null;
    const suspendedBy = regionSlumps(modifiers, region.id);
    areas.push({
      kind: 'area',
      id: region.id,
      name: region.name,
      count,
      tierBonus,
      nextTier: next,
      propertyIds: owned.filter((o) => o.station.regionId === region.id).map((o) => o.property.id),
      suspendedBy,
      bonus: rival || suspendedBy.length > 0 ? 0 : tierBonus,
      stationIds,
      others,
      rival,
      stations: { ...(index.regionStations.get(region.id) ?? { total: 0, open: 0 }) },
    });
  }

  const industries: IndustrySynergy[] = [];
  for (const group of INDUSTRY_GROUPS) {
    const members = owned.filter((o) => group.categories.includes(o.property.category));
    if (members.length === 0) continue;
    const categories = group.categories.filter((c) =>
      members.some((o) => o.property.category === c),
    );
    const { bonus: tierBonus, next } = tierFor(INDUSTRY_SYNERGY_TIERS, categories.length);
    const suspendedBy = groupSlumps(modifiers, group);
    industries.push({
      kind: 'industry',
      id: group.id,
      name: group.name,
      count: categories.length,
      tierBonus,
      nextTier: next,
      propertyIds: members.map((o) => o.property.id),
      suspendedBy,
      bonus: suspendedBy.length > 0 ? 0 : tierBonus,
      groupCategories: group.categories,
      categories,
    });
  }

  const basisByProperty: Record<PropertyId, SynergyBasis> = {};
  const bonusByProperty: Record<PropertyId, number> = {};
  for (const { property, station } of owned) {
    const area = areas.find((a) => a.id === station.regionId);
    const group = industryGroupOf(property.category);
    const industry = group ? industries.find((i) => i.id === group.id) : undefined;
    const basis: SynergyBasis = {
      regionId: station.regionId,
      area: area && !area.rival ? area.tierBonus : 0,
      category: property.category,
      industry: industry?.tierBonus ?? 0,
    };
    basisByProperty[property.id] = basis;
    bonusByProperty[property.id] = synergyBonusAt(basis, modifiers);
  }
  return { playerId, areas, industries, basisByProperty, bonusByProperty };
}

/** 全プレイヤーの相乗効果(プレイヤーの順) */
export function evaluateSynergies(state: GameState): PlayerSynergies[] {
  const index = buildIndex(state);
  return state.players.map((p) => evaluateWith(state, p.id, index));
}

/** 1人の相乗効果 */
export function evaluatePlayerSynergies(state: GameState, playerId: PlayerId): PlayerSynergies {
  return evaluateWith(state, playerId, buildIndex(state));
}

/** 相乗効果の段階の変化(購入・取引・破産の前後)。ログの detail と同じ形 */
export type SynergyChange = Extract<GameLogDetail, { kind: 'synergy' }>['changes'][number];

interface StructuralBonus {
  kind: SynergyKind;
  id: string;
  value: number;
}

/** 段階どおりの加算(商圏の競合で不成立なら 0。経済イベントによる停止は含めない) */
function structuralBonuses(synergies: PlayerSynergies): Map<string, StructuralBonus> {
  const result = new Map<string, StructuralBonus>();
  for (const a of synergies.areas) {
    result.set(`area:${a.id}`, { kind: 'area', id: a.id, value: a.rival ? 0 : a.tierBonus });
  }
  for (const i of synergies.industries) {
    result.set(`industry:${i.id}`, { kind: 'industry', id: i.id, value: i.tierBonus });
  }
  return result;
}

/**
 * 2つの状態の間で段階が変わった相乗効果(プレイヤーの順、商圏 → 産業の順)。
 * 変化後に破産しているプレイヤーは除く(物件を手放して脱落したため)。
 */
export function diffSynergies(before: GameState, after: GameState): SynergyChange[] {
  return diffSynergyLists(evaluateSynergies(before), evaluateSynergies(after), after);
}

/** diffSynergies と同じ。評価済みの相乗効果を使い回す(購入前の見込みで何度も比べるため) */
export function diffSynergyLists(
  before: PlayerSynergies[],
  after: PlayerSynergies[],
  afterState: GameState,
): SynergyChange[] {
  const was = new Map(before.map((s) => [s.playerId, s]));
  const changes: SynergyChange[] = [];
  for (const now of after) {
    if (findPlayer(afterState, now.playerId)?.status.bankrupt) continue;
    const prev = was.get(now.playerId);
    const beforeValues = prev ? structuralBonuses(prev) : new Map<string, StructuralBonus>();
    const afterValues = structuralBonuses(now);
    const keys = [...new Set([...beforeValues.keys(), ...afterValues.keys()])].sort(
      (a, b) => Number(b.startsWith('area')) - Number(a.startsWith('area')),
    );
    for (const key of keys) {
      const b = beforeValues.get(key);
      const a = afterValues.get(key);
      const entry = (a ?? b)!;
      const beforeValue = b?.value ?? 0;
      const afterValue = a?.value ?? 0;
      if (beforeValue === afterValue) continue;
      const status =
        entry.kind === 'area'
          ? now.areas.find((x) => x.id === entry.id)
          : now.industries.find((x) => x.id === entry.id);
      changes.push({
        playerId: now.playerId,
        kind: entry.kind,
        id: entry.id,
        before: beforeValue,
        after: afterValue,
        suspended: !!status && status.suspendedBy.length > 0,
      });
    }
  }
  return changes;
}

/** 相乗効果の名前(地域名・グループ名) */
export function synergyName(state: GameState, kind: SynergyKind, id: string): string {
  if (kind === 'area') return state.map.regions.find((r) => r.id === id)?.name ?? id;
  return INDUSTRY_GROUPS.find((g) => g.id === id)?.name ?? id;
}

function percent(rate: number): string {
  return `${Math.round(rate * 1000) / 10}%`;
}

/**
 * 所有者が替わる操作(購入・取引・破産)の後に呼び、段階が変わった相乗効果をログに残す。変化がなければそのまま返す。
 */
export function logSynergyChanges(before: GameState, after: GameState): GameState {
  const changes = diffSynergies(before, after);
  if (changes.length === 0) return after;
  const text = changes
    .map((c) => {
      const name = findPlayer(after, c.playerId)?.name ?? c.playerId;
      const label = `${c.kind === 'area' ? '商圏' : '産業'}「${synergyName(after, c.kind, c.id)}」`;
      const result =
        c.after === 0
          ? '不成立'
          : `+${percent(c.after)}${c.before > 0 ? `(前 +${percent(c.before)})` : ''}`;
      return `${name}の${label}${result}${c.suspended && c.after > 0 ? '(不況で停止中)' : ''}`;
    })
    .join('、');
  return addLog(after, 'synergy', `相乗効果の変化: ${text}`, undefined, {
    kind: 'synergy',
    changes,
  });
}

/** 物件を持たせた仮の状態(購入した場合の見込みに使う。状態の検査はしない) */
export function withOwner(state: GameState, playerId: PlayerId, propertyId: PropertyId): GameState {
  return {
    ...state,
    properties: state.properties.map((p) =>
      p.id === propertyId ? { ...p, ownerPlayerId: playerId } : p,
    ),
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, ownedPropertyIds: [...p.ownedPropertyIds, propertyId] } : p,
    ),
  };
}
