import type { GameState, ItemDefinition, ItemUsageTiming, PlayerId } from '../types';
import { findPlayer } from './helpers';
import { isItemUsableNow } from './items';

/**
 * 手番の操作ができるかどうかと、できないときの理由。
 *
 * 画面が「今できること」と「できない理由」を示すための読み取り専用の判定で、ルールそのものは変えない。
 * 判定は game.ts の各 move の受け付け条件(gameOver・turnStage)と items.ts の handleUseItem に合わせてあり、
 * 一致していることを __tests__/turnActions.test.ts が実際の move で確かめる。
 */
export type ActionAvailability = { available: true } | { available: false; reason: string };

export interface ItemActionAvailability {
  instanceId: string;
  definition: ItemDefinition;
  availability: ActionAvailability;
}

export interface TurnActions {
  playerId: PlayerId;
  /** サイコロを振る(rollAndMove) */
  roll: ActionAvailability;
  /** 候補から行き先を選んで移動する(moveTo)。どの候補を選んでいるかは画面側で扱う */
  move: ActionAvailability;
  /** ターンを終了する(endTurn) */
  endTurn: ActionAvailability;
  /** 所持アイテムごとの使用可否(所持している順。定義の見つからないものは除く) */
  items: ItemActionAvailability[];
}

const AVAILABLE: ActionAvailability = { available: true };

function unavailable(reason: string): ActionAvailability {
  return { available: false, reason };
}

/** 使用タイミングの言い表し。「〜に使えます」の形で理由に使う */
const TIMING_LABELS: Record<ItemUsageTiming, string> = {
  beforeRoll: 'サイコロを振る前',
  afterRoll: 'サイコロを振った後、行き先を選ぶ前',
  afterArrival: '駅に到着した後',
};

/** アイテムを使えるタイミングの説明(例:「サイコロを振る前に使えます」) */
export function describeUsableTimings(definition: Pick<ItemDefinition, 'usableTimings'>): string {
  const labels = definition.usableTimings.map((t) => TIMING_LABELS[t]);
  return labels.length === 0 ? '使えるタイミングがありません' : `${labels.join('・')}に使えます`;
}

/**
 * 現在手番のプレイヤーが今できる操作を判定する。
 * 物件・ショップの購入可否は物件一覧・ショップがそれぞれ表示するため、ここでは扱わない。
 */
export function getTurnActions(state: GameState, itemDefinitions: ItemDefinition[]): TurnActions {
  const playerId = state.currentPlayerId;
  const player = findPlayer(state, playerId);
  const blocked = state.gameOver
    ? 'ゲームは終了しました'
    : !player
      ? 'プレイヤーが見つかりません'
      : player.status.bankrupt
        ? `${player.name}は破産しています`
        : null;

  const items: ItemActionAvailability[] = (player?.inventory ?? []).flatMap((owned) => {
    const definition = itemDefinitions.find((d) => d.id === owned.itemId);
    if (!definition) return [];
    const availability = blocked
      ? unavailable(blocked)
      : isItemUsableNow(definition, state.turnStage)
        ? AVAILABLE
        : unavailable(describeUsableTimings(definition));
    return [{ instanceId: owned.instanceId, definition, availability }];
  });

  if (blocked) {
    const reason = unavailable(blocked);
    // 到着時の支払いなどで手番の途中に破産したときも、ターン終了だけはできる
    // (できないと次のプレイヤーへ手番が回らず、3人以上のゲームが進まなくなる)
    const endTurn =
      !state.gameOver && player?.status.bankrupt && state.turnStage === 'arrived'
        ? AVAILABLE
        : reason;
    return { playerId, roll: reason, move: reason, endTurn, items };
  }

  switch (state.turnStage) {
    case 'idle':
      return {
        playerId,
        roll: AVAILABLE,
        move: unavailable('サイコロを振ると、行き先を選べます'),
        endTurn: unavailable('サイコロを振って移動してから、ターンを終了できます'),
        items,
      };
    case 'awaitingDestination':
      return {
        playerId,
        roll: unavailable('このターンはもう振りました。行き先を選んでください'),
        move:
          state.reachableStationIds.length > 0
            ? AVAILABLE
            : unavailable('たどり着ける駅がありません'),
        endTurn: unavailable('行き先に移動してから、ターンを終了できます'),
        items,
      };
    case 'arrived':
      return {
        playerId,
        roll: unavailable('このターンはもう移動しました'),
        move: unavailable('このターンはもう移動しました'),
        endTurn: AVAILABLE,
        items,
      };
  }
}
