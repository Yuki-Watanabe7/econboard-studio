import type { ComponentType } from 'react';
import type { LineStub, LineStyle } from '../map/routeModel';
import type { SceneryProps, SkylineFeatures } from './common';
import { DefaultScenery } from './DefaultScenery';
import { EconopolisScenery } from './EconopolisScenery';
import { TOKYO_LINE_STUBS, TOKYO_LINE_STYLES } from './tokyoLines';
import { TokyoScenery } from './TokyoScenery';

/**
 * シナリオ固有の外観。ゲームデータ(GameScenario)には持たせず、表示層だけで完結させる。
 * ここに登録していないシナリオも DEFAULT_APPEARANCE で破綻なく表示できる。
 * 共通 UI(配色・パネル・操作部品)は styles/app.css と各コンポーネントが受け持つ。
 */
export interface ScenarioAppearance {
  /** セットアップ画面のシナリオ紹介(1行) */
  tagline: string;
  /** 盤面の背景イラスト(駅・路線の下に敷く SVG) */
  Scenery: ComponentType<SceneryProps>;
  /** セットアップ・終了画面の街並みの特徴 */
  skyline: SkylineFeatures;
  /**
   * 路線(地理データの lineId)ごとの色・記号。指定のない路線には共通の予備色を順に割り当てる。
   * 地理データのないシナリオでは使われず、接続は路線色のない線で描く。
   */
  lineStyles?: Record<string, LineStyle>;
  /** 地図の範囲外へ線路が続く端 */
  lineStubs?: LineStub[];
}

export const DEFAULT_APPEARANCE: ScenarioAppearance = {
  tagline: '路線をたどって街を巡り、物件に投資して総資産を競う',
  Scenery: DefaultScenery,
  skyline: {},
};

const APPEARANCES: Record<string, ScenarioAppearance> = {
  econopolis: {
    tagline: '湾と丘に囲まれた架空の街を巡る、基本の小さなマップ',
    Scenery: EconopolisScenery,
    skyline: { hills: true, harbor: true },
  },
  'tokyo-subway': {
    tagline: '東京23区の地下鉄13路線をたどり、街の産業に投資する',
    Scenery: TokyoScenery,
    skyline: { river: true, viaduct: true, highrise: true },
    lineStyles: TOKYO_LINE_STYLES,
    lineStubs: TOKYO_LINE_STUBS,
  },
};

export function getScenarioAppearance(scenarioId: string): ScenarioAppearance {
  return APPEARANCES[scenarioId] ?? DEFAULT_APPEARANCE;
}

export type { SceneryProps } from './common';
