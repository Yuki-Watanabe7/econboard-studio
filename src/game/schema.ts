import { z } from 'zod';
import { PROPERTY_CATEGORIES, type GameMap, type Property } from './types';

/**
 * ゲームデータの Zod スキーマ。
 *
 * 将来のマップエディタや外部 JSON 読み込みの入口で使う想定。
 * 型 (types.ts) と二重定義になるが、実行時検証には schema、
 * コード内の静的型には types を使い分ける。
 */

export const regionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});

/** 駅マス種別。types.ts の StationType と対応させる(種別追加時は両方を更新) */
export const stationTypeSchema = z.enum(['normal', 'event', 'cashEvent', 'item', 'shop']);

/** ショップマスの品揃え。types.ts の ShopOffer と対応させる */
export const shopOfferSchema = z.object({
  itemId: z.string().min(1),
  price: z.number().int().positive(),
});

export const stationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  regionId: z.string().min(1),
  stationType: stationTypeSchema,
  shopOffers: z.array(shopOfferSchema).min(1).optional(),
  position: z.object({ x: z.number(), y: z.number() }),
  connectedStationIds: z.array(z.string()),
  propertyIds: z.array(z.string()),
});

export const routeEdgeSchema = z.object({
  id: z.string().min(1),
  fromStationId: z.string().min(1),
  toStationId: z.string().min(1),
});

export const gameMapSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  regions: z.array(regionSchema).min(1),
  stations: z.array(stationSchema).min(2),
  edges: z.array(routeEdgeSchema).min(1),
});

const propertyCategorySchema = z.enum(PROPERTY_CATEGORIES);

export const propertySchema = z.object({
  id: z.string().min(1),
  stationId: z.string().min(1),
  name: z.string().min(1),
  category: propertyCategorySchema,
  price: z.number().positive(),
  basePrice: z.number().positive(),
  baseYieldRate: z.number().positive().max(1),
  ownerPlayerId: z.string().nullable(),
  riskLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  growthPotential: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  description: z.string(),
});

/** 編集データの物件。basePrice は組み立て時に導出する(types.ts の PropertySeed と対応) */
export const propertySeedSchema = propertySchema.omit({ basePrice: true });

export const economicEffectSchema = z.object({
  target: z.discriminatedUnion('type', [
    z.object({ type: z.literal('region'), id: z.string().min(1) }),
    z.object({ type: z.literal('category'), id: propertyCategorySchema }),
  ]),
  yieldMultiplier: z.number().positive().optional(),
  valueMultiplier: z.number().positive().optional(),
});

export const economicEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  forecastHeadline: z.string().trim().min(1).optional(),
  effects: z.array(economicEffectSchema).min(1),
  durationMonths: z.number().int().positive().nullable(),
});

/** 所持金イベントの効果。types.ts の CashEventEffect と対応させる(種別追加時は両方を更新) */
export const cashEventEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('income'), amount: z.number().int().positive() }),
  z.object({ type: z.literal('payment'), amount: z.number().int().positive() }),
  z.object({
    type: z.literal('paymentPerProperty'),
    amountPerProperty: z.number().int().positive(),
  }),
  z.object({ type: z.literal('paymentNetWorthRate'), rate: z.number().positive().max(1) }),
  z.object({ type: z.literal('incomeToPoorest'), amount: z.number().int().positive() }),
]);

export const cashEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  effect: cashEventEffectSchema,
});

/** アイテム使用タイミング。types.ts の ItemUsageTiming と対応させる */
export const itemUsageTimingSchema = z.enum(['beforeRoll', 'afterRoll', 'afterArrival']);

/** アイテム効果。types.ts の ItemEffect と対応させる(種別追加時は両方を更新) */
export const itemEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('grantCash'), amount: z.number().int().positive() }),
  z.object({ type: z.literal('multiRoll'), diceCount: z.number().int().min(2) }),
  z.object({ type: z.literal('rerollDice') }),
  z.object({ type: z.literal('shortenMove') }),
  z.object({ type: z.literal('purchaseDiscount'), limit: z.number().int().positive() }),
]);

export const itemDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  usableTimings: z.array(itemUsageTimingSchema).min(1),
  effect: itemEffectSchema,
});

const gameDataSchema = z.object({ map: gameMapSchema, properties: z.array(propertySchema) });

function checkUniqueIds(entries: { id: string }[], label: string, ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  for (const { id } of entries) {
    if (seen.has(id)) ctx.addIssue({ code: 'custom', message: `${label}: ID が重複 ${id}` });
    seen.add(id);
  }
}

function checkGameData(
  { map, properties }: { map: GameMap; properties: Property[] },
  ctx: z.RefinementCtx,
) {
  const report = (message: string) => ctx.addIssue({ code: 'custom', message });
  checkUniqueIds(map.regions, 'region', ctx);
  checkUniqueIds(map.stations, 'station', ctx);
  checkUniqueIds(map.edges, 'edge', ctx);
  checkUniqueIds(properties, 'property', ctx);
  const regionIds = new Set(map.regions.map((r) => r.id));
  const stationIds = new Set(map.stations.map((s) => s.id));
  const propertyIds = new Set(properties.map((p) => p.id));

  for (const station of map.stations) {
    if (station.shopOffers) {
      if (station.stationType !== 'shop')
        report(`station ${station.id}: ショップ以外に品揃えがあります`);
      checkUniqueIds(
        station.shopOffers.map((o) => ({ id: o.itemId })),
        'shopOffer',
        ctx,
      );
    }
    if (!regionIds.has(station.regionId)) {
      report(`station ${station.id}: 未定義の region ${station.regionId}`);
    }
    for (const id of station.connectedStationIds) {
      if (!stationIds.has(id)) {
        report(`station ${station.id}: 未定義の接続先 ${id}`);
      }
    }
    for (const id of station.propertyIds) {
      if (!propertyIds.has(id)) {
        report(`station ${station.id}: 未定義の物件 ${id}`);
      }
    }
  }

  for (const edge of map.edges) {
    if (!stationIds.has(edge.fromStationId) || !stationIds.has(edge.toStationId)) {
      report(`edge ${edge.id}: 未定義の駅を参照している`);
    }
    if (edge.fromStationId === edge.toStationId) {
      report(`edge ${edge.id}: 自己ループは許可されない`);
    }
  }

  for (const property of properties) {
    if (!stationIds.has(property.stationId)) {
      report(`property ${property.id}: 未定義の駅 ${property.stationId}`);
    }
  }
}

/** 既存のマップ・物件単位の検証入口。シナリオの検証でも同じ参照検査を使う。 */
export function validateGameData(map: GameMap, properties: Property[]): string[] {
  const result = gameDataSchema.superRefine(checkGameData).safeParse({ map, properties });
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}

const nonEmpty = z.string().min(1);

/** 地理資料の駅と、ゲームの駅マスを別々の ID で管理する。source は出典記録への参照。 */
const geographySchema = z.object({
  credits: z.array(z.object({ label: nonEmpty, url: z.string().url() })).optional(),
  stations: z.array(
    z.object({
      id: nonEmpty,
      name: nonEmpty,
      gameStationId: nonEmpty,
      coordinates: z
        .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
        .optional(),
      source: nonEmpty,
    }),
  ),
  // 支線や対象範囲外で途切れる区間は、同じ lineId の別区間として駅順を保持する。
  lineSections: z.array(
    z.object({
      lineId: nonEmpty,
      stops: z.array(z.object({ stationId: nonEmpty, stationNumber: nonEmpty })).min(1),
      source: nonEmpty,
    }),
  ),
  transfers: z.array(
    z.object({ fromStationId: nonEmpty, toStationId: nonEmpty, source: nonEmpty }),
  ),
});

export type ScenarioGeography = z.infer<typeof geographySchema>;

export const scenarioSchema = gameDataSchema
  .extend({
    id: nonEmpty,
    name: nonEmpty,
    startStationId: nonEmpty,
    destinationReward: z.object({
      base: z.number().int().positive(),
      perStep: z.number().int().nonnegative(),
      maxSteps: z.number().int().positive(),
    }),
    economicEvents: z.array(economicEventSchema),
    cashEvents: z.array(cashEventSchema),
    geography: geographySchema.optional(),
  })
  .superRefine((scenario, ctx) => {
    checkGameData(scenario, ctx);
    const report = (message: string) => ctx.addIssue({ code: 'custom', message });
    const stationIds = new Set(scenario.map.stations.map((s) => s.id));
    const regionIds = new Set(scenario.map.regions.map((r) => r.id));
    if (!stationIds.has(scenario.startStationId))
      report(`未定義の開始駅 ${scenario.startStationId}`);
    checkUniqueIds(scenario.economicEvents, 'economicEvent', ctx);
    checkUniqueIds(scenario.cashEvents, 'cashEvent', ctx);
    for (const event of scenario.economicEvents) {
      for (const { target } of event.effects) {
        if (target.type === 'region' && !regionIds.has(target.id)) {
          report(`event ${event.id}: 未定義の地域 ${target.id}`);
        }
      }
    }

    const geo = scenario.geography;
    if (!geo) return;
    checkUniqueIds(geo.stations, 'geography.station', ctx);
    const physicalIds = new Set(geo.stations.map((s) => s.id));
    for (const station of geo.stations) {
      if (!stationIds.has(station.gameStationId)) {
        report(`実在駅 ${station.id}: 未定義のゲームマス ${station.gameStationId}`);
      }
    }
    for (const section of geo.lineSections) {
      for (const stop of section.stops) {
        if (!physicalIds.has(stop.stationId))
          report(`路線 ${section.lineId}: 未定義の実在駅 ${stop.stationId}`);
      }
    }
    for (const transfer of geo.transfers) {
      if (!physicalIds.has(transfer.fromStationId) || !physicalIds.has(transfer.toStationId)) {
        report(`乗換 ${transfer.fromStationId} → ${transfer.toStationId}: 未定義の実在駅`);
      }
    }
  });
