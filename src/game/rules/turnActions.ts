import type {
  GameState,
  ItemDefinition,
  ItemUsageTiming,
  PlayerId,
  PropertyId,
  ShopOffer,
  Station,
  StationId,
  TradeOffer,
} from '../types';
import { findPlayer, findStation, PAYMENT_REQUIRED } from './helpers';
import { MAX_INVENTORY_SIZE, isInventoryFull, isItemUsableNow, itemEffectBlock } from './items';
import { purchasePrice } from './property';
import type { PurchaseOutlook } from './preview';
import { validateTradeAcceptance, validateTradeOffer, type TradeOfferInput } from './trade';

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

/** ゲーム終了・破産など、手番のどの操作もできない理由(なければ null) */
function blockedReason(state: GameState, playerId: PlayerId): string | null {
  const player = findPlayer(state, playerId);
  if (state.gameOver) return 'ゲームは終了しました';
  if (state.pendingPayment) return PAYMENT_REQUIRED;
  if (!player) return 'プレイヤーが見つかりません';
  if (player.status.bankrupt) return `${player.name}は破産しています`;
  return null;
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
 * 現在手番のプレイヤーが今できる手番の操作(サイコロ・移動・ターン終了・アイテム)を判定する。
 * 物件の購入・ショップ・トレードは getPropertyActions / getShopActions / getTradeActions で判定する。
 */
export function getTurnActions(state: GameState, itemDefinitions: ItemDefinition[]): TurnActions {
  const playerId = state.currentPlayerId;
  const player = findPlayer(state, playerId);
  const blocked = blockedReason(state, playerId);

  const items: ItemActionAvailability[] = (player?.inventory ?? []).flatMap((owned) => {
    const definition = itemDefinitions.find((d) => d.id === owned.itemId);
    if (!definition) return [];
    let reason = blocked;
    if (!reason && !isItemUsableNow(definition, state.turnStage))
      reason = describeUsableTimings(definition);
    if (!reason && player) reason = itemEffectBlock(state, player, definition.effect);
    const availability = reason ? unavailable(reason) : AVAILABLE;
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

/** 物件1件を今買えるか(現在手番のプレイヤーがいる駅の物件) */
export interface PropertyPurchaseAction {
  propertyId: PropertyId;
  /** 所有者と所持金から見た区分(rules/preview.ts の到着プレビューと同じ区分) */
  outlook: PurchaseOutlook;
  purchasePrice: number;
  /** outlook が short のときの不足額。それ以外は 0 */
  shortfall: number;
  /** 購入(buyProperty)を今送れるか。できないときは理由 */
  availability: ActionAvailability;
}

export interface PropertyActions {
  /** 現在手番のプレイヤーがいる駅(いなければ null) */
  stationId: StationId | null;
  /** 駅にある物件の購入可否(駅データの propertyIds の順) */
  properties: PropertyPurchaseAction[];
}

/**
 * 現在手番のプレイヤーがいる駅の物件を、今買えるかと買えない理由。
 * 判定は game.ts の buyProperty move(ゲーム終了・到着後か)と property.ts の buyProperty に合わせてある。
 */
export function getPropertyActions(state: GameState): PropertyActions {
  const playerId = state.currentPlayerId;
  const player = findPlayer(state, playerId);
  const station = player ? findStation(state, player.currentStationId) : undefined;
  if (!player || !station) return { stationId: null, properties: [] };
  const blocked = blockedReason(state, playerId);

  const properties = station.propertyIds.flatMap((propertyId): PropertyPurchaseAction[] => {
    const property = state.properties.find((p) => p.id === propertyId);
    if (!property) return [];
    const price = purchasePrice(property.price, state.purchaseDiscountLimit);
    let outlook: PurchaseOutlook;
    if (property.ownerPlayerId === playerId) outlook = 'ownedBySelf';
    else if (property.ownerPlayerId !== null) outlook = 'ownedByOther';
    else outlook = player.cash >= price ? 'affordable' : 'short';
    const shortfall = outlook === 'short' ? price - player.cash : 0;
    const owner = property.ownerPlayerId ? findPlayer(state, property.ownerPlayerId) : undefined;

    let availability: ActionAvailability;
    if (blocked) availability = unavailable(blocked);
    else if (outlook === 'ownedBySelf') availability = unavailable('すでに所有しています');
    else if (outlook === 'ownedByOther')
      availability = unavailable(`${owner?.name ?? '他のプレイヤー'}が所有しています`);
    else if (state.turnStage !== 'arrived')
      availability = unavailable('この駅に到着した手番で購入できます');
    else if (outlook === 'short')
      availability = unavailable(`現金が${shortfall.toLocaleString()}G足りません`);
    else availability = AVAILABLE;
    return [{ propertyId, outlook, shortfall, availability, purchasePrice: price }];
  });
  return { stationId: station.id, properties };
}

/** ショップの品1つを今買えるか */
export interface ShopOfferAction {
  offer: ShopOffer;
  definition: ItemDefinition;
  /** 現金の不足額(足りていれば 0) */
  shortfall: number;
  /** 購入(buyShopItem)を今送れるか。できないときは理由 */
  availability: ActionAvailability;
}

export interface ShopActions {
  stationId: StationId;
  /** 所持上限に達していて、どの品も買えない */
  inventoryFull: boolean;
  /** 品揃えの購入可否(品揃えの順。定義の見つからない品は除く) */
  offers: ShopOfferAction[];
}

/** 下見・店頭・購入処理が同じ駅の同じ商品と価格を参照する。 */
export function shopCatalog(
  station: Station,
  definitions: ItemDefinition[],
  defaults: ShopOffer[],
) {
  if (station.stationType !== 'shop') return [];
  return (station.shopOffers ?? defaults).flatMap((offer) => {
    const definition = definitions.find((d) => d.id === offer.itemId);
    return definition ? [{ offer, definition }] : [];
  });
}

/**
 * 現在手番のプレイヤーがショップマスにいるとき、品ごとに今買えるかと買えない理由(ショップにいなければ null)。
 * 判定は game.ts の buyShopItem move(ゲーム終了・到着後・ショップマスか)と items.ts の buyShopItem に合わせてある。
 */
export function getShopActions(
  state: GameState,
  itemDefinitions: ItemDefinition[],
  shopOffers: ShopOffer[],
): ShopActions | null {
  const playerId = state.currentPlayerId;
  const player = findPlayer(state, playerId);
  const station = player ? findStation(state, player.currentStationId) : undefined;
  if (!player || station?.stationType !== 'shop') return null;
  const blocked = blockedReason(state, playerId);
  const full = isInventoryFull(player);

  const offers = shopCatalog(station, itemDefinitions, shopOffers).map(
    ({ offer, definition }): ShopOfferAction => {
      const shortfall = Math.max(0, offer.price - player.cash);
      let availability: ActionAvailability;
      if (blocked) availability = unavailable(blocked);
      else if (state.turnStage !== 'arrived')
        availability = unavailable('ショップに到着した手番で購入できます');
      else if (full) availability = unavailable(`所持上限(${MAX_INVENTORY_SIZE}個)に達しています`);
      else if (shortfall > 0)
        availability = unavailable(`現金が${shortfall.toLocaleString()}G足りません`);
      else availability = AVAILABLE;
      return { offer, definition, shortfall, availability };
    },
  );
  return { stationId: station.id, inventoryFull: full, offers };
}

/** 未解決のトレードの提案と、受諾・拒否ができるか */
export interface PendingTradeActions {
  offer: TradeOffer;
  /** この提案が有効な残りの手番数(今の手番を含む。0 にはならない) */
  turnsLeft: number;
  accept: ActionAvailability;
  reject: ActionAvailability;
}

export interface TradeActions {
  /** 現在手番のプレイヤーが新しい提案を作れるか(中身の検査は checkTradeProposal) */
  propose: ActionAvailability;
  /** 未解決の提案(なければ null) */
  pending: PendingTradeActions | null;
}

/** 受諾できない理由を画面向けの言葉にする(validateTradeAcceptance の理由に対応) */
const ACCEPT_REASONS: Record<string, string> = {
  提案者の現金が不足している: '提案した側の現金が、提示額に足りなくなっています',
  受諾側の現金が不足している: '受け取る側の現金が、要求額に足りません',
  提示物件の所有状況が変わっている: '提示された物件の持ち主が変わっています',
  要求物件の所有状況が変わっている: '求められた物件の持ち主が変わっています',
};

/**
 * トレードの提案・受諾・拒否ができるか。判定は game.ts のトレードの move(ゲーム終了)と
 * trade.ts の validateTradeOffer / validateTradeAcceptance / rejectTradeOffer に合わせてある。
 * ローカルの1画面共有プレイのため、受諾・拒否は手番に関わらず同じ画面から行う(README の既知の制約)。
 */
export function getTradeActions(state: GameState): TradeActions {
  const blocked = blockedReason(state, state.currentPlayerId);
  const offer =
    state.pendingTradeOffer && state.pendingTradeOffer.status === 'pending'
      ? state.pendingTradeOffer
      : null;

  let propose: ActionAvailability;
  if (blocked) propose = unavailable(blocked);
  else if (offer)
    propose = unavailable('未解決の提案があります。受諾か拒否で決まると、新しく提案できます');
  else propose = AVAILABLE;

  if (!offer) return { propose, pending: null };
  const rejectReason = state.gameOver || state.pendingPayment ? blocked : null;
  const acceptInvalid = state.gameOver
    ? 'ゲームは終了しました'
    : validateTradeAcceptance(state, offer.id);
  return {
    propose,
    pending: {
      offer,
      turnsLeft: Math.max(1, offer.expiresOnTurn - state.turnNumber + 1),
      accept:
        acceptInvalid === null
          ? AVAILABLE
          : unavailable(ACCEPT_REASONS[acceptInvalid] ?? acceptInvalid),
      reject: rejectReason ? unavailable(rejectReason) : AVAILABLE,
    },
  };
}

/** 提案の中身を検査して画面向けの理由を返す(validateTradeOffer の理由に対応) */
const PROPOSAL_REASONS: Record<string, string> = {
  現金額は0以上の整数でなければならない: '金額は0以上の整数で入力してください',
  空のオファーは作成できない: '買い取りたい物件か金額を選んでください',
  提示額が所持金を超えている: '提示額が所持金を超えています',
  要求した物件の中に相手が所有していないものがある: 'その物件は相手の持ち物ではなくなっています',
  提示した物件の中に自分が所有していないものがある: '自分の持ち物ではない物件が含まれています',
};

/**
 * 現在手番のプレイヤーからの提案(fromPlayerId は現在手番のプレイヤー)を今送れるか。
 * 送れないときは、提案そのものができない理由(getTradeActions の propose)か、中身の問題を返す。
 */
export function checkTradeProposal(
  state: GameState,
  input: Omit<TradeOfferInput, 'fromPlayerId'>,
): ActionAvailability {
  const { propose } = getTradeActions(state);
  if (!propose.available) return propose;
  const invalid = validateTradeOffer(state, { ...input, fromPlayerId: state.currentPlayerId });
  return invalid === null ? AVAILABLE : unavailable(PROPOSAL_REASONS[invalid] ?? invalid);
}
