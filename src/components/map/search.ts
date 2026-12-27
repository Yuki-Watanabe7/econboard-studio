import type { GameMap, StationId } from '../../game/types';
import type { RouteModel } from './routeModel';

/** 駅検索(マス名・構成する実在駅名・駅番号)。DOM に依存しない純粋関数 */

export interface SearchEntry {
  id: StationId;
  name: string;
  /** マス名と異なる構成駅の名前 */
  aliases: string[];
  numbers: string[];
}

export interface SearchHit {
  entry: SearchEntry;
  /** マス名以外で一致したときの一致した名前・駅番号 */
  matched?: string;
}

/** 表記ゆれを吸収する(全角/半角・大小文字・ヶ/ケ・空白・副名称の括弧) */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ヶヵ]/g, 'ケ')
    .replace(/[〈〉()\s・]/g, '');
}

export function buildSearchIndex(map: GameMap, model: RouteModel): SearchEntry[] {
  return map.stations.map((station) => {
    const members = model.membersByStation.get(station.id) ?? [];
    return {
      id: station.id,
      name: station.name,
      aliases: [...new Set(members.map((m) => m.name).filter((name) => name !== station.name))],
      numbers: members.flatMap((m) => m.numbers.map((n) => n.number)),
    };
  });
}

export function searchStations(index: SearchEntry[], query: string, limit = 8): SearchHit[] {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const scored: { hit: SearchHit; score: number; order: number }[] = [];
  index.forEach((entry, order) => {
    const name = normalizeSearchText(entry.name);
    let score = -1;
    let matched: string | undefined;
    if (name.startsWith(q)) score = 0;
    else if (name.includes(q)) score = 1;
    else {
      const alias = entry.aliases.find((a) => normalizeSearchText(a).includes(q));
      const number = entry.numbers.find((n) => normalizeSearchText(n).startsWith(q));
      if (alias) {
        score = normalizeSearchText(alias).startsWith(q) ? 2 : 3;
        matched = alias;
      } else if (number) {
        score = normalizeSearchText(number) === q ? 2 : 4;
        matched = number;
      }
    }
    if (score >= 0) scored.push({ hit: { entry, matched }, score, order });
  });
  return scored
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .slice(0, limit)
    .map((s) => s.hit);
}
