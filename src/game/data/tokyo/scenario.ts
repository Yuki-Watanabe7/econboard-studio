import { shopStock } from '../items';
import { buildProperties, buildStations } from '../../sampleData';
import type { ScenarioGeography } from '../../schema';
import { propertySeedSchema, stationTypeSchema } from '../../schema';
import type { GameScenario, RouteEdge } from '../../types';
import { cashEvents, economicEvents } from './events';
import propertyTable from './properties.tsv?raw';
import stopTable from './stops.tsv?raw';
import squareTable from './squares.tsv?raw';
import transferTable from './transfers.tsv?raw';

const metro = 'https://www.tokyometro.jp/station/';
const toei = 'https://www.kotsu.metro.tokyo.jp/subway/';
const railSource = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html';
const wardSource = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html';

function rows(table: string) {
  return table
    .trimEnd()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split('\t'));
}

const stops = rows(stopTable).map(([number, name, site, lat, lon, ward]) => ({
  number,
  name,
  site,
  ward,
  coordinates: { latitude: Number(lat), longitude: Number(lon) },
}));
const stopsByNumber = new Map(stops.map((stop) => [stop.number, stop]));

// 都心の業務街は投資、外縁は長距離移動、乗換・観光の拠点は行き先の調整を重視。
const business = shopStock('investment-coupon', 'double-dice', 'reroll-dice');
const express = shopStock('triple-dice', 'double-dice', 'reroll-dice');
const local = shopStock('one-less', 'reroll-dice', 'investment-coupon');
const interchange = shopStock('one-less', 'double-dice', 'triple-dice');
const shops = new Map([
  ...['G07', 'H12', 'T08', 'Y18', 'A12', 'E19'].map((id) => [id, business] as const),
  ...['H20', 'T02', 'I21', 'I27', 'E34'].map((id) => [id, express] as const),
  ...['T04', 'C15', 'N14', 'I11', 'S03', 'E25'].map((id) => [id, local] as const),
  ...['Z12', 'N03', 'A08', 'E26'].map((id) => [id, interchange] as const),
]);

const squares = rows(squareTable);
export const propertyCandidateIds = squares.filter((row) => row[3] === '○').map((row) => row[0]);
const squareForSite = new Map<string, string>();
const seeds = squares.map(([id, members, type, , x, y]) => {
  const representative = stopsByNumber.get(id);
  if (!representative) throw new Error(`代表駅が未定義: ${id}`);
  for (const member of members.split(' ')) {
    if (squareForSite.has(member)) throw new Error(`実在駅のマスが重複: ${member}`);
    squareForSite.set(member, id);
  }
  return {
    id,
    name: representative.name.split('〈')[0],
    regionId: representative.ward,
    stationType: stationTypeSchema.parse(type),
    shopOffers: shops.get(id),
    position: { x: Number(x), y: Number(y) },
  };
});

const stations = stops
  .filter((s) => s.number === s.site)
  .map((s) => ({
    id: s.site,
    name: s.name,
    coordinates: s.coordinates,
    gameStationId: squareForSite.get(s.site)!,
    source: railSource,
  }));

// 各区間の両端も記す。番号の欠落を詰めたり支線を本線につないだりしない。
function sequence(prefix: string, first: number, last: number) {
  return Array.from(
    { length: last - first + 1 },
    (_, i) => prefix + String(first + i).padStart(2, '0'),
  );
}
function section(lineId: string, source: string, numbers: string[]) {
  return {
    lineId,
    source,
    stops: numbers.map((stationNumber) => {
      const stop = stopsByNumber.get(stationNumber);
      if (!stop) throw new Error(`駅番号が未定義: ${stationNumber}`);
      return { stationNumber, stationId: stop.site };
    }),
  };
}
const lineSections = [
  section('銀座線', metro + 'line_ginza/', sequence('G', 1, 19)),
  section('丸ノ内線', metro + 'line_marunouchi/', sequence('M', 1, 25)),
  section('丸ノ内線', metro + 'line_marunouchi/', [...sequence('Mb', 3, 5), 'M06']),
  section('日比谷線', metro + 'line_hibiya/', sequence('H', 1, 22)),
  section('東西線', metro + 'line_tozai/', sequence('T', 1, 17)),
  section('千代田線', metro + 'line_chiyoda/', sequence('C', 1, 20)),
  section('有楽町線', metro + 'line_yurakucho/', sequence('Y', 2, 24)),
  section('半蔵門線', metro + 'line_hanzomon/', sequence('Z', 1, 14)),
  section('南北線', metro + 'line_namboku/', sequence('N', 1, 19)),
  section('副都心線', metro + 'line_fukutoshin/', sequence('F', 2, 16)),
  section('浅草線', toei + 'asakusa/', sequence('A', 1, 20)),
  section('三田線', toei + 'mita/', sequence('I', 1, 27)),
  section('新宿線', toei + 'shinjuku/', sequence('S', 1, 20)),
  section('大江戸線', toei + 'oedo/', ['E28', ...sequence('E', 1, 38)]),
];

const transfers = rows(transferTable).map(([fromStationId, toStationId]) => ({
  fromStationId,
  toStationId,
  source: lineSections.find((s) => s.stops.some((stop) => stop.stationNumber === fromStationId))!
    .source,
}));

const geography: ScenarioGeography = {
  stations,
  lineSections,
  transfers,
  credits: [
    { label: '駅位置：国土交通省「国土数値情報（鉄道）2024年版」を加工', url: railSource },
    { label: '区の判定：同「行政区域」2025年版を加工', url: wardSource },
    { label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    { label: '東京メトロ 駅案内', url: metro },
    { label: '東京都交通局 各駅情報', url: toei + 'stations/' },
  ],
};

const edges = new Map<string, RouteEdge>();
function connect(fromSite: string, toSite: string) {
  const from = squareForSite.get(fromSite);
  const to = squareForSite.get(toSite);
  if (!from || !to) throw new Error(`対応するマスが未定義: ${fromSite} / ${toSite}`);
  if (from === to) return;
  const [fromStationId, toStationId] = [from, to].sort();
  const id = `${fromStationId}-${toStationId}`;
  edges.set(id, { id, fromStationId, toStationId });
}
for (const { stops } of lineSections) {
  stops.slice(1).forEach((next, i) => connect(stops[i].stationId, next.stationId));
}
for (const t of transfers) connect(t.fromStationId, t.toStationId);
const routes = [...edges.values()];

// 物件は商圏単位のマスに置く。数値はゲーム上の仮定で、初期所有者はいない。
const properties = buildProperties(
  rows(propertyTable).map(
    ([id, stationId, name, category, price, yieldRate, risk, growth, description]) =>
      propertySeedSchema.parse({
        id,
        stationId,
        name,
        category,
        price: Number(price),
        baseYieldRate: Number(yieldRate),
        ownerPlayerId: null,
        riskLevel: Number(risk),
        growthPotential: Number(growth),
        description,
      }),
  ),
);

export const tokyoScenario: GameScenario = {
  id: 'tokyo-subway',
  name: '東京地下鉄',
  destinationReward: { base: 600, perStep: 150, maxSteps: 12 },
  startStationId: 'M18',
  map: {
    id: 'tokyo-subway',
    name: '東京地下鉄',
    regions: [...new Set(seeds.map((s) => s.regionId))].map((id) => ({ id, name: id })),
    stations: buildStations(seeds, routes, properties),
    edges: routes,
  },
  properties,
  economicEvents,
  cashEvents,
  geography,
};
