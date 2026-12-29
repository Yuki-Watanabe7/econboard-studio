/** ゲームの年は4月から翌3月まで。4月に年度が切り替わる。 */
export const START_MONTH = 4;
export const SETTLEMENT_MONTH = START_MONTH - 1;
const MONTHS_PER_YEAR = 12;

type YearMonth = { year: number; month: number };

/** 年度内の順序。4月が0、12月が8、1月が9、3月が11。 */
function monthIndex(month: number): number {
  return (month + MONTHS_PER_YEAR - START_MONTH) % MONTHS_PER_YEAR;
}

/** 当月を含む、3月末までの月数。 */
export function monthsUntilSettlement(month: number): number {
  return MONTHS_PER_YEAR - monthIndex(month);
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  return a.year !== b.year ? a.year - b.year : monthIndex(a.month) - monthIndex(b.month);
}

export function addMonths(base: YearMonth, months: number): YearMonth {
  const offset = monthIndex(base.month) + months;
  const years = Math.floor(offset / MONTHS_PER_YEAR);
  const withinYear = offset - years * MONTHS_PER_YEAR;
  return {
    year: base.year + years,
    month: ((START_MONTH - 1 + withinYear) % MONTHS_PER_YEAR) + 1,
  };
}
