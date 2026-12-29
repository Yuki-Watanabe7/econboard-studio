import { describe, expect, it } from 'vitest';
import { listScenarios, getScenario } from '../../game/scenarios';
import { sampleItems } from '../../game/sampleData';
import { CATEGORY_ORDER, CATEGORY_STYLES, categoryStyle, countByCategory } from '../art/categories';
import { itemArt } from '../art/items';
import { PIECE_BOUNDS, PIECE_STYLES, pieceNumber, pieceStyle } from '../art/pieces';
import { PLAYER_COLORS, playerColor } from '../constants';
import { boxesOverlap } from '../map/labels';
import { dominantCategory } from '../map/markers';
import {
  ACTIVE_PIECE_SCALE,
  IDLE_PIECE_SCALE,
  layoutPieces,
  layoutStationPieces,
  type StationPieces,
} from '../map/pieces';
import { markerScale, pieceScale } from '../map/viewport';

/** 駒の左右の端(白い縁取りを含む) */
function extent(slot: StationPieces['slots'][number]) {
  const half = (PIECE_BOUNDS.width * slot.scale) / 2;
  return { left: slot.x - half, right: slot.x + half };
}

describe('プレイヤー駒の見分け方', () => {
  it('4人までの駒は色・形(車両の種類)・番号がすべて異なる', () => {
    const styles = ['0', '1', '2', '3'].map(pieceStyle);
    expect(new Set(styles.map((s) => s.color)).size).toBe(4);
    expect(new Set(styles.map((s) => s.model)).size).toBe(4);
    expect(new Set(styles.map((s) => s.modelLabel)).size).toBe(4);
    expect(['0', '1', '2', '3'].map(pieceNumber)).toEqual([1, 2, 3, 4]);
  });

  it('プレイヤー色は駒の車体色と同じ値を使う', () => {
    expect(PLAYER_COLORS).toEqual(PIECE_STYLES.map((s) => s.color));
    expect(playerColor('2')).toBe(PIECE_STYLES[2].color);
  });
});

describe('同じ駅にいる駒の並べ方', () => {
  const radius = 13;

  it('駅マークの上の台に、プレイヤー番号の順で重ならずに並べる', () => {
    const group = layoutStationPieces('S', ['3', '0', '2', '1'], '2', radius);
    expect(group.slots.map((s) => s.playerId)).toEqual(['0', '1', '2', '3']);
    for (let i = 1; i < group.slots.length; i++) {
      expect(extent(group.slots[i - 1]).right).toBeLessThanOrEqual(extent(group.slots[i]).left);
    }
    // 足元はすべて台の上面にそろい、台は駅マークより上にあって柱でつながる
    for (const slot of group.slots) expect(slot.y).toBe(group.platform.y);
    expect(group.platform.y + group.platform.height).toBe(group.stem.top);
    expect(group.stem.bottom).toBe(-radius);
    expect(group.stem.top).toBeLessThan(group.stem.bottom);
    // 台は全員の駒の幅を覆い、駒の並びは駅の真上で左右対称
    expect(group.platform.x).toBeLessThanOrEqual(extent(group.slots[0]).left);
    expect(group.platform.x + group.platform.width).toBeGreaterThanOrEqual(
      extent(group.slots[3]).right,
    );
    expect(extent(group.slots[0]).left).toBeCloseTo(-extent(group.slots[3]).right);
  });

  it('手番の駒だけを大きくし、手番が替わっても並び順は変えない', () => {
    const first = layoutStationPieces('S', ['0', '1', '2'], '0', radius);
    const next = layoutStationPieces('S', ['0', '1', '2'], '1', radius);
    expect(first.slots.map((s) => [s.playerId, s.active, s.scale])).toEqual([
      ['0', true, ACTIVE_PIECE_SCALE],
      ['1', false, IDLE_PIECE_SCALE],
      ['2', false, IDLE_PIECE_SCALE],
    ]);
    expect(next.slots.filter((s) => s.active).map((s) => s.playerId)).toEqual(['1']);
    expect(next.slots.map((s) => s.playerId)).toEqual(first.slots.map((s) => s.playerId));
    expect(ACTIVE_PIECE_SCALE).toBeGreaterThan(IDLE_PIECE_SCALE);
  });

  it('手番を示さないとき(ゲーム終了後)はすべて同じ大きさにする', () => {
    const group = layoutStationPieces('S', ['0', '1'], null, radius);
    expect(group.slots.every((s) => !s.active && s.scale === IDLE_PIECE_SCALE)).toBe(true);
  });

  it('駒と台を囲む箱は駅マークに重ならず、すべての駒を含む(駅名はこの箱を避ける)', () => {
    const group = layoutStationPieces('S', ['0', '1'], '0', radius);
    const station = { x: -radius, y: -radius, width: radius * 2, height: radius * 2 };
    expect(boxesOverlap(group.box, station)).toBe(false);
    for (const slot of group.slots) {
      const top = slot.y + PIECE_BOUNDS.y * slot.scale;
      expect(top).toBeGreaterThanOrEqual(group.box.y);
      expect(extent(slot).left).toBeGreaterThanOrEqual(group.box.x);
      expect(extent(slot).right).toBeLessThanOrEqual(group.box.x + group.box.width);
    }
  });

  it('盤面の全員を駅ごとにまとめる(駅が違えば別々の台に1人ずつ)', () => {
    const groups = layoutPieces(
      [
        { id: '0', currentStationId: 'A' },
        { id: '1', currentStationId: 'B' },
        { id: '2', currentStationId: 'A' },
      ],
      '1',
      (id) => (id === 'A' ? 9 : 13),
    );
    expect(groups.map((g) => [g.stationId, g.slots.map((s) => s.playerId)])).toEqual([
      ['A', ['0', '2']],
      ['B', ['1']],
    ]);
    expect(groups[0].stem.bottom).toBe(-9);
    expect(groups[1].slots[0].active).toBe(true);
  });
});

describe('駒の表示倍率', () => {
  it('原寸付近では駅マークと同じ倍率で、引いた表示ほど駅マークより大きくする(上限あり)', () => {
    expect(pieceScale(0.9)).toBeCloseTo(markerScale(0.9));
    expect(pieceScale(0.3)).toBeGreaterThan(markerScale(0.3));
    expect(pieceScale(0.05)).toBeCloseTo(markerScale(0.05) * 1.45);
  });
});

describe('物件の業種の絵柄', () => {
  it('両シナリオの物件はすべて既定の業種の絵柄で描ける(共通の建物に落ちない)', () => {
    for (const { id } of listScenarios()) {
      for (const property of getScenario(id).properties) {
        expect(Object.keys(CATEGORY_STYLES)).toContain(property.category);
      }
    }
    expect(categoryStyle('unknown-category').label).toBe('物件');
  });

  it('駅の絵柄は基準価格の合計が最も大きい業種、同額なら先に現れた業種にする', () => {
    expect(dominantCategory([])).toBeUndefined();
    expect(
      dominantCategory([
        { category: 'food', basePrice: 1000 },
        { category: 'tech', basePrice: 4800 },
      ]),
    ).toBe('tech');
    expect(
      dominantCategory([
        { category: 'food', basePrice: 1500 },
        { category: 'retail', basePrice: 2000 },
        { category: 'food', basePrice: 1500 },
      ]),
    ).toBe('food');
    expect(
      dominantCategory([
        { category: 'retail', basePrice: 2000 },
        { category: 'tourism', basePrice: 2000 },
      ]),
    ).toBe('retail');
  });

  it('業種ごとの件数は既定の順に並べる', () => {
    expect(
      countByCategory([
        { category: 'tech' },
        { category: 'food' },
        { category: 'mystery' },
        { category: 'tech' },
      ]),
    ).toEqual([
      { category: 'food', count: 1 },
      { category: 'tech', count: 2 },
      { category: 'mystery', count: 1 },
    ]);
    expect(CATEGORY_ORDER).toEqual([
      'food',
      'tourism',
      'industry',
      'retail',
      'tech',
      'finance',
      'realEstate',
      'logistics',
      'education',
    ]);
  });
});

describe('アイテムの絵柄', () => {
  it('アイテム ID ではなく効果の種類から絵柄を決め、既存のアイテムはすべて固有の絵柄になる', () => {
    const kinds = Object.fromEntries(sampleItems.map((d) => [d.id, itemArt(d)]));
    expect(kinds['grant-cash-small'].kind).toBe('cash');
    expect(kinds['double-dice']).toMatchObject({ kind: 'dice', diceCount: 2 });
    expect(kinds['triple-dice']).toMatchObject({ kind: 'dice', diceCount: 3 });
    expect(kinds['reroll-dice'].kind).toBe('reroll');
    // 同じ効果を持つ新しいアイテムは同じ絵柄を使う
    expect(itemArt({ effect: { type: 'grantCash', amount: 2000 } }).kind).toBe('cash');
    expect(itemArt({ effect: { type: 'multiRoll', diceCount: 5 } }).diceCount).toBe(3);
  });
});
