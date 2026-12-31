import type { FinalRankingEntry, GameState, RuleResult } from '../types';
import { addMonths, monthsUntilSettlement, SETTLEMENT_MONTH } from './calendar';
import { addLog, findPlayer, findStation, updatePlayer, PAYMENT_REQUIRED } from './helpers';
import {
  accruedIncome,
  calculatePropertyIncome,
  expireModifiers,
  recalculateAllNetWorth,
} from './economy';
import { updateEconomicNews } from './news';
import { fluctuatePropertyPrices } from './propertyValuation';
import { evaluateSynergies } from './synergy';

// 総資産の計算は評価額の計算と一緒に economy.ts に置く(経済イベントの適用時にも再計算するため)。
// 決算まわりから使う既存の呼び出しのために、ここからも公開する
export { calculateNetWorth, recalculateAllNetWorth } from './economy';

/**
 * 月次処理。月が進んだ直後に呼ぶ。
 * - 期限切れの経済 modifier を除去
 * - 総資産を再計算
 */
export function settleMonth(state: GameState): GameState {
  let next = expireModifiers(state);
  next = recalculateAllNetWorth(next);
  next = addLog(next, 'settlement', `${next.currentYear}年目${next.currentMonth}月になった`);
  return next;
}

/**
 * 月末の所有者に当月分を帰属させる。翌月の効果失効・価格改定より先に1回だけ行う。
 * 相乗効果は月末の所有の組み合わせと、その月に効いている経済イベント(停止)で決まる。
 */
function accrueMonthlyIncome(state: GameState): GameState {
  const synergies = evaluateSynergies(state);
  const players = state.players.map((player, index) => {
    if (player.status.bankrupt || !player.ownedPropertyIds.length) return player;
    const { bonusByProperty } = synergies[index];
    const monthlyTwelfths = player.ownedPropertyIds.reduce((sum, id) => {
      const property = state.properties.find((p) => p.id === id);
      const station = property && findStation(state, property.stationId);
      if (!property || !station) return sum;
      return (
        sum +
        calculatePropertyIncome(
          property,
          station.regionId,
          state.economicState,
          bonusByProperty[id] ?? 0,
        )
      );
    }, 0);
    return { ...player, accruedIncomeTwelfths: player.accruedIncomeTwelfths + monthlyTwelfths };
  });
  return { ...state, players };
}

/** 確定済みの収益だけを現金に移す。破産による途中終了では前月末までが対象。 */
export function settleYear(state: GameState, early = false): GameState {
  let next = state;
  for (const player of state.players) {
    if (player.status.bankrupt || (early && !player.accruedIncomeTwelfths)) continue;
    const income = accruedIncome(player);
    next = updatePlayer(next, player.id, (p) => ({
      ...p,
      cash: p.cash + income,
      accruedIncomeTwelfths: 0,
    }));
    next = addLog(
      next,
      'settlement',
      `${early ? '終了時決算' : '年次決算'}: ${player.name} は物件収益 ${income}G を受け取った`,
      player.id,
      {
        kind: 'propertyIncome',
        playerId: player.id,
        amount: income,
        year: next.currentYear,
        early,
      },
    );
  }
  return recalculateAllNetWorth(next);
}

/**
 * 総資産降順の最終順位を作る。同額は同順位、次の順位は人数分飛ぶ(1,1,3 形式)。
 * 破産者は脱落扱いとし、総資産に関わらず非破産者より下位に置く(破産者同士は総資産降順)。
 */
export function buildFinalRanking(state: GameState): FinalRankingEntry[] {
  const sorted = [...state.players].sort((a, b) => {
    if (a.status.bankrupt !== b.status.bankrupt) return a.status.bankrupt ? 1 : -1;
    return b.netWorth - a.netWorth;
  });
  let prev: { netWorth: number; bankrupt: boolean } | null = null;
  let prevRank = 1;
  return sorted.map((player, index) => {
    const bankrupt = player.status.bankrupt;
    const isTie = prev !== null && player.netWorth === prev.netWorth && bankrupt === prev.bankrupt;
    const rank = isTie ? prevRank : index + 1;
    prev = { netWorth: player.netWorth, bankrupt };
    prevRank = rank;
    return { playerId: player.id, netWorth: player.netWorth, rank, bankrupt };
  });
}

/**
 * 開始時は年目を0とする。入金額は清算直前の未入金収益から、清算処理と同じ丸めで記録する。
 * 年度をまたぐときは価格改定・期限切れを反映した4月開始時の総資産で比較する。
 */
export function recordSettlement(next: GameState, before?: GameState, early = false): GameState {
  const ranking = (next.gameOver ? next.finalRanking : buildFinalRanking(next)).map((entry) => {
    const prior = before && findPlayer(before, entry.playerId);
    const income = prior && !entry.bankrupt ? accruedIncome(prior) : 0;
    return { ...entry, income };
  });
  const record = {
    year: before?.currentYear ?? 0,
    month: before?.currentMonth ?? next.currentMonth,
    early,
    ranking,
  };
  return { ...next, settlementHistory: [...next.settlementHistory, record] };
}

/**
 * 破産で途中終了した場合は、残った未入金収益を清算する。
 * 総資産を再計算して最終順位を確定し、gameOver 状態にする。
 * 同額1位が複数いる場合は全員を勝者とする。
 */
export function finalizeGame(state: GameState): GameState {
  if (state.gameOver) return state;
  const settled = state.players.some((p) => p.accruedIncomeTwelfths)
    ? settleYear(state, true)
    : recalculateAllNetWorth(state);
  return finishGame(settled, state, true);
}

function finishGame(settled: GameState, before: GameState, early: boolean): GameState {
  const finalRanking = buildFinalRanking(settled);
  const winnerPlayerIds = finalRanking.filter((e) => e.rank === 1).map((e) => e.playerId);
  const next: GameState = {
    ...settled,
    gameOver: true,
    finalRanking,
    winnerPlayerIds,
    pendingTradeOffer: null,
    purchaseDiscountLimit: 0,
    lastDiceRoll: null,
    lastDiceRolls: [],
    reachableStationIds: [],
    turnStage: 'idle',
  };
  const winnerNames = winnerPlayerIds.map((id) => findPlayer(next, id)?.name ?? id).join(' と ');
  return addLog(
    recordSettlement(next, before, early),
    'system',
    `ゲーム終了! 優勝は ${winnerNames}(総資産 ${finalRanking[0]?.netWorth.toLocaleString()}G)`,
    undefined,
    { kind: 'gameOver', winnerPlayerIds },
  );
}

/**
 * 全プレイヤーの手番が一巡した際のカレンダー進行。
 * 月末の所有者に当月分を計上する。3月が終わる場合は年次決算(settleYear)→ 物件価格改定(fluctuatePropertyPrices)を
 * 行ってから年を繰り上げる。改定後の総資産再計算は settleMonth が行う。
 * 最終年(gameLengthYears 年目)の年次決算後は年を繰り上げずゲームを終了する。
 * 価格改定は「翌年の価格」を決める処理のため、ゲームが終了する年には行わない
 * (最終順位が最後の決断の後の運だけで動くのを避ける)。
 * 乱数は価格改定と経済ニュースに使う(rollDice と同様に注入してテスト可能にする)。
 */
export function advanceMonth(state: GameState, random: () => number): GameState {
  if (state.gameOver) return state;
  let next = accrueMonthlyIncome(state);
  const closing = state.currentMonth === SETTLEMENT_MONTH ? next : null;
  if (closing) {
    next = settleYear(closing);
    if (state.currentYear >= state.gameLengthYears) return finishGame(next, closing, false);
    next = fluctuatePropertyPrices(next, random);
  }
  const { year, month } = addMonths({ year: state.currentYear, month: state.currentMonth }, 1);
  next = settleMonth({ ...next, currentYear: year, currentMonth: month });
  if (closing) next = recordSettlement(next, closing);
  return updateEconomicNews(next, random);
}

/**
 * ゲーム終了までに残っている月数(現在の月を含む)。
 * 最終年(gameLengthYears 年目)の3月の手番一巡後、年次決算をもって終了する。終了後は 0。
 */
export function countRemainingMonths(
  state: Pick<GameState, 'currentYear' | 'currentMonth' | 'gameLengthYears' | 'gameOver'>,
): number {
  if (state.gameOver) return 0;
  return (
    (state.gameLengthYears - state.currentYear) * 12 + monthsUntilSettlement(state.currentMonth)
  );
}

/** 手番終了時の共通処理。ターン番号を進め、一巡していれば月も進める */
export function endPlayerTurn(
  state: GameState,
  isLastPlayerInRound: boolean,
  random: () => number,
): RuleResult {
  if (state.pendingPayment) return { ok: false, reason: PAYMENT_REQUIRED };
  let next: GameState = {
    ...state,
    turnNumber: state.turnNumber + 1,
    purchaseDiscountLimit: 0,
    lastDiceRoll: null,
    lastDiceRolls: [],
    reachableStationIds: [],
    turnStage: 'idle',
  };
  if (isLastPlayerInRound) {
    next = advanceMonth(next, random);
  }
  // 失効したトレードオファーを掃除する
  const offer = next.pendingTradeOffer;
  if (offer && offer.expiresOnTurn < next.turnNumber) {
    next = addLog(next, 'trade', 'トレードオファーは期限切れになった', undefined, {
      kind: 'trade',
      status: 'expired',
      offer: { ...offer, status: 'cancelled' },
    });
    next = { ...next, pendingTradeOffer: null };
  }
  return { ok: true, state: next };
}
