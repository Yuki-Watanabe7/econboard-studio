import type { Anchor } from './geometry';

/**
 * 東京地下鉄シナリオの背景に置く水辺・緑地の配置。
 *
 * 盤面の駅配置は郊外を圧縮した独自のものなので、実際の緯度経度から投影せず、
 * 「この2駅の間を川が通る」といった駅どうしの位置関係で描く。
 * 第三者の路線図・地図画像は使っていない(形は駅の表示座標から作った独自の略図)。
 */

/** 隅田川: 岩淵から千住で南へ折れ、浅草・両国・清澄白河・月島の西側を通って河口へ */
export const SUMIDA_RIVER: readonly Anchor[] = [
  { x: 1120, y: -40 },
  { station: 'N18', dx: 60, dy: -40 }, // 志茂の北東
  { station: 'N17', dx: 70, dy: -25 }, // 王子神谷の北東
  { x: 1480, y: 330 },
  { between: ['C17', 'H22'] }, // 町屋 / 北千住
  { between: ['H21', 'H22'] }, // 南千住 / 北千住
  { station: 'H21', dx: 75, dy: 60 },
  { between: ['G19', 'A19'] }, // 浅草 / 本所吾妻橋
  { between: ['A17', 'E12'] }, // 蔵前 / 両国
  { between: ['A16', 'E12'] }, // 浅草橋 / 両国
  { between: ['S10', 'S11'] }, // 浜町 / 森下
  { between: ['H14', 'Z11'] }, // 人形町 / 清澄白河
  { between: ['H13', 'T12'] }, // 茅場町 / 門前仲町
  { station: 'H12', dx: 42, dy: 18 }, // 八丁堀の東
  { between: ['H11', 'Y21'] }, // 築地 / 月島
  { between: ['E18', 'E17'] }, // 築地市場 / 勝どき
  { x: 1700, y: 1840 },
];

/** 荒川: 北千住の北を東へ流れ、東大島と船堀、南砂町と西葛西の間を通って河口へ */
export const ARAKAWA_RIVER: readonly Anchor[] = [
  { x: 1160, y: -60 },
  { x: 1450, y: 120 },
  { x: 1750, y: 230 },
  { between: ['H22', 'C19'] }, // 北千住 / 綾瀬
  { x: 2250, y: 560 },
  { x: 2400, y: 850 },
  { x: 2480, y: 1080 },
  { x: 2545, y: 1250 }, // 東大島 / 船堀
  { x: 2500, y: 1400 },
  { between: ['T15', 'T16'] }, // 南砂町 / 西葛西
  { x: 2430, y: 1710 },
];

/** 江戸川: 篠崎の東を流れる都の東端 */
export const EDOGAWA_RIVER: readonly Anchor[] = [
  { x: 2910, y: 560 },
  { x: 2870, y: 1000 },
  { x: 2858, y: 1320 },
  { x: 2850, y: 1680 },
];

/**
 * 東京湾の海岸線(東端 → 臨海部 → 品川方面 → 下端)。盤面の外側の角で閉じて海面にする。
 * 臨海部の埋立地は省略している。
 */
export const TOKYO_BAY_COAST: readonly Anchor[] = [
  { x: 3100, y: 1690 },
  { x: 2880, y: 1668 },
  { station: 'T17', dx: 66, dy: 86 }, // 葛西の南
  { x: 2560, y: 1662 },
  { x: 2430, y: 1705 }, // 荒川河口
  { x: 2330, y: 1800 },
  { station: 'Y24', dx: 25, dy: 92 }, // 新木場の南
  { station: 'Y23', dx: -2, dy: 92 }, // 辰巳の南
  { station: 'Y22', dx: 41, dy: 107 }, // 豊洲の南東
  { x: 1890, y: 1832 },
  { station: 'E17', dx: 12, dy: 66 }, // 勝どきの南
  { x: 1700, y: 1840 }, // 隅田川河口
  { station: 'E19', dx: 71, dy: 80 }, // 汐留の南東
  { station: 'A09', dx: 40, dy: 74 }, // 大門の南東
  { station: 'A08', dx: 82, dy: 8 }, // 三田の東
  { station: 'A07', dx: 85, dy: 64 }, // 泉岳寺の南東
  { x: 1300, y: 2250 },
  { x: 1268, y: 2460 },
  { x: 1250, y: 2760 },
  { x: 3100, y: 2760 },
];

export interface GreenSpace {
  name: string;
  center: Anchor;
  rx: number;
  ry: number;
  /** 周囲に堀(水面の縁取り)を描く */
  moat?: boolean;
}

/** 大きな緑地(皇居・公園)。駅や駅名に重ならない大きさにしている */
export const TOKYO_GREEN_SPACES: readonly GreenSpace[] = [
  // 竹橋・大手町・二重橋前・桜田門・半蔵門に囲まれた位置
  {
    name: '皇居',
    center: { centroid: ['T08', 'M18', 'C10', 'Y17', 'Z05'] },
    rx: 70,
    ry: 66,
    moat: true,
  },
  { name: '北の丸', center: { between: ['T07', 'T08'], dx: -3, dy: 6 }, rx: 22, ry: 18 },
  { name: '上野の森', center: { between: ['C14', 'G16'], dx: -4, dy: 22 }, rx: 30, ry: 30 },
  { name: '新宿の庭園', center: { station: 'M10', dx: -56, dy: -15 }, rx: 36, ry: 24 },
  { name: '代々木の杜', center: { station: 'F14', dx: -87, dy: 16 }, rx: 50, ry: 56 },
  { name: '芝の公園', center: { station: 'I06', dx: 57, dy: 52 }, rx: 28, ry: 20 },
  { name: '浜の庭園', center: { station: 'E19', dx: 71, dy: 53 }, rx: 32, ry: 20 },
  { name: '光が丘の公園', center: { station: 'E38', dx: -57, dy: 83 }, rx: 34, ry: 26 },
  { name: '臨海の公園', center: { station: 'T17', dx: 16, dy: 69 }, rx: 40, ry: 16 },
];

/** 不忍池のような小さな池 */
export const TOKYO_PONDS: readonly { center: Anchor; rx: number; ry: number }[] = [
  { center: { station: 'G16', dx: -56, dy: 34 }, rx: 13, ry: 10 },
];

/** テスト用: 上記で参照するすべての指定 */
export const TOKYO_SCENERY_ANCHORS: readonly Anchor[] = [
  ...SUMIDA_RIVER,
  ...ARAKAWA_RIVER,
  ...EDOGAWA_RIVER,
  ...TOKYO_BAY_COAST,
  ...TOKYO_GREEN_SPACES.map((g) => g.center),
  ...TOKYO_PONDS.map((p) => p.center),
];
