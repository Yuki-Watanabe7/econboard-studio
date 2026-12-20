import { econopolisScenario, scenarioDefinitions } from './data/scenarios';
import { scenarioSchema } from './schema';
import type { GameMap, GameScenario } from './types';

export const DEFAULT_SCENARIO_ID = econopolisScenario.id;

/** 同梱データを一度だけ検証する。手番中のイベント参照では再検証しない。 */
const scenarios = new Map<string, GameScenario>();
for (const definition of scenarioDefinitions) {
  if (scenarios.has(definition.id)) throw new Error(`シナリオ ID が重複: ${definition.id}`);
  scenarios.set(definition.id, scenarioSchema.parse(definition));
}

export function getScenario(id: string): GameScenario {
  const scenario = scenarios.get(id);
  if (!scenario) throw new Error(`未定義のシナリオ ID: ${id}`);
  return scenario;
}

export function getGameScenario(state: { scenarioId?: string; map: GameMap }): GameScenario {
  if (state.scenarioId !== undefined) return getScenario(state.scenarioId);
  // シナリオ選択導入前の状態は、当時のマップ ID が一致する場合に限り識別できる。
  if (state.map.id === econopolisScenario.map.id) return getScenario(econopolisScenario.id);
  throw new Error(`マップ ${state.map.id} のシナリオ ID がありません`);
}
