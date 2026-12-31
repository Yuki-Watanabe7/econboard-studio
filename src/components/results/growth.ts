import type { SettlementRecord } from '../../game/types';

export function settlementLabel(record: SettlementRecord) {
  if (!record.year) return '開始時';
  return `${record.year}年目${record.month}月${record.early ? '・途中終了' : '末'}`;
}

/** 比較元が0以下なら率の意味が定まらない。小さい変化を ±0% とも表示しない。 */
export function growthRate(before: number, after: number) {
  if (before <= 0) return '—';
  if (before === after) return '0%';
  const magnitude = (Math.abs(after - before) / before) * 100;
  const sign = after > before ? '+' : '−';
  if (magnitude < 0.05) return `0.05%未満の${after > before ? '増加' : '減少'}`;
  return `${sign}${magnitude.toFixed(1)}%`;
}
