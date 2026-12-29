import { tokyoScenario } from './tokyo/scenario';
import { sampleCashEvents, sampleEvents, sampleMap, sampleProperties } from '../sampleData';
import type { GameScenario } from '../types';

export const econopolisScenario: GameScenario = {
  id: 'econopolis',
  name: 'エコノポリス',
  map: sampleMap,
  properties: sampleProperties,
  destinationReward: { base: 200, perStep: 100, maxSteps: 4 },
  startStationId: 'central',
  economicEvents: sampleEvents,
  cashEvents: sampleCashEvents,
};

export const scenarioDefinitions: readonly GameScenario[] = [econopolisScenario, tokyoScenario];
