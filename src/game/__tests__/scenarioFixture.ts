import { buildProperties, buildStations } from '../sampleData';
import type { GameScenario } from '../types';

const properties = buildProperties([
  {
    id: 'mill',
    stationId: 'port',
    name: '製粉所',
    category: 'industry',
    price: 300,
    baseYieldRate: 0.1,
    ownerPlayerId: null,
    riskLevel: 1,
    growthPotential: 1,
    description: '',
  },
]);
const edges = [
  { id: 'pq', fromStationId: 'port', toStationId: 'quay' },
  { id: 'qm', fromStationId: 'quay', toStationId: 'market' },
  { id: 'mp', fromStationId: 'market', toStationId: 'port' },
];
const stations = buildStations(
  [
    { id: 'port', name: '港', regionId: 'delta', stationType: 'normal', position: { x: 0, y: 0 } },
    {
      id: 'quay',
      name: '埠頭',
      regionId: 'delta',
      stationType: 'event',
      position: { x: 10, y: 10 },
    },
    {
      id: 'market',
      name: '市場',
      regionId: 'delta',
      stationType: 'cashEvent',
      position: { x: 20, y: 0 },
    },
  ],
  edges,
  properties,
);

export const testScenario: GameScenario = {
  id: 'delta-test',
  name: '河口',
  destinationReward: { base: 100, perStep: 50, maxSteps: 3 },
  startStationId: 'port',
  properties,
  map: {
    id: 'harbor-map',
    name: '港線',
    regions: [{ id: 'delta', name: '河口' }],
    stations,
    edges,
  },
  economicEvents: [
    {
      id: 'port-growth',
      name: '港の繁栄',
      description: '',
      durationMonths: 3,
      effects: [{ target: { type: 'region', id: 'delta' }, yieldMultiplier: 2 }],
    },
  ],
  cashEvents: [
    { id: 'port-fee', name: '入港料', description: '', effect: { type: 'payment', amount: 37 } },
  ],
};
