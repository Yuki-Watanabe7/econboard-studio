import { isMoveAdjusted } from '../game/rules/movement';
import type { CSSProperties, ReactNode } from 'react';
import type {
  ActionAvailability,
  ItemActionAvailability,
  PropertyActions,
  TurnActions,
} from '../game/rules/turnActions';
import type { GameState } from '../game/types';
import { ItemIcon } from './art/ItemArt';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { playerColor } from './constants';
import { Icon, type IconName } from './Icon';
import type { SideTab } from './SidePanel';
import { DiceTray } from './turn/DiceTray';
import type { RollTiming } from './turn/motion';
import { TURN_STEPS, turnStepIndex, type TurnPhase } from './turn/phase';

interface ActionDockProps {
  G: GameState;
  currentPlayerId: string;
  /** 画面から見た手番の段階(サイコロが転がっている最中を含む) */
  phase: TurnPhase;
  /** 今できる操作と、できない理由(rules/turnActions.ts) */
  actions: TurnActions;
  /** 今いる駅の物件の購入可否(rules/turnActions.ts の getPropertyActions) */
  propertyActions: PropertyActions;
  /** 未解決のトレードの提案(届いていることを知らせ、パネルへの入口を出す) */
  pendingTrade?: { fromName: string; toName: string };
  /** サイコロの演出の長さ(転がっている最中の表示に使う) */
  rollTiming: RollTiming;
  /** 移動の演出の最中の進み具合(phase が moving のときに渡す) */
  travel?: { toStationName: string; steps: number; step: number };
  /** 段階が替わった直後など、連打を防ぐために主な操作を受け付けない間は true */
  locked?: boolean;
  /** 移動先として選んでいる候補の駅名(未選択なら undefined) */
  selectedStationName?: string;
  onRoll: () => void;
  onUseItem: (instanceId: string) => void;
  onSkipRoll: () => void;
  /** 移動の演出をやめて、すぐに到着させる */
  onSkipTravel?: () => void;
  /** 選んでいる候補への移動を確定する */
  onConfirmMove: () => void;
  onEndTurn: () => void;
  onOpenTab: (tab: SideTab) => void;
  /** 盤面を目的地とその近くの移動候補が見える位置へ動かす */
  onShowNearDestination: () => void;
  onShowResult: () => void;
}

/** アイテムを使うボタンの文言。効果の種類で決める(サイコロ系は「振る」操作の別の選択肢として見せる) */
function itemActionLabel(item: ItemActionAvailability): string {
  const { definition } = item;
  switch (definition.effect.type) {
    case 'multiRoll':
      return `${definition.name}で振る(${definition.effect.diceCount}個)`;
    case 'shortenMove':
      return `${definition.name}で1歩短縮`;
    case 'purchaseDiscount':
      return '次の物件を10%引きにする';
    case 'rerollDice':
      return `${definition.name}で振り直す`;
    default:
      return `${definition.name}を使う`;
  }
}

interface MainButton {
  /** 'end'(ターン終了)は段階によらず右端に置き、別の操作の連打で押されない位置に保つ */
  slot: 'main' | 'end';
  label: string;
  icon: IconName;
  iconAfter?: boolean;
  onClick: () => void;
  availability: ActionAvailability;
  /** 強調しない操作(演出のスキップ)。連打防止の対象にもしない */
  quiet?: boolean;
}

/**
 * 手番の操作部(画面右下)。誰の手番か・手番の流れのどこにいるか・今やること(主な操作)を示し、
 * できない操作はボタンを無効にして理由を添える。サイコロ系のアイテムは「振る」の別の選択肢として並べる。
 */
export function ActionDock({
  G,
  currentPlayerId,
  phase,
  actions,
  propertyActions,
  pendingTrade,
  rollTiming,
  travel,
  locked = false,
  selectedStationName,
  onRoll,
  onUseItem,
  onSkipRoll,
  onSkipTravel,
  onConfirmMove,
  onEndTurn,
  onOpenTab,
  onShowNearDestination,
  onShowResult,
}: ActionDockProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  const station = G.map.stations.find((s) => s.id === player?.currentStationId);

  if (phase === 'over') {
    return (
      <section className="action-dock action-dock--over" aria-label="ゲーム終了">
        <div className="action-dock-title">
          <Icon name="crown" size={20} />
          ゲーム終了
        </div>
        <p className="action-dock-message">最終順位が確定しました。</p>
        <div className="action-dock-buttons">
          <button type="button" className="button-primary" onClick={onShowResult}>
            結果を見る
          </button>
        </div>
      </section>
    );
  }

  const stepIndex = turnStepIndex(phase);
  const propertiesHere = propertyActions.properties;
  const purchasable = propertiesHere.filter((p) => p.availability.available);
  const unowned = propertiesHere.filter((p) => p.outlook === 'affordable' || p.outlook === 'short');
  const atShop = station?.stationType === 'shop';
  const usableItems = actions.items.filter((i) => i.availability.available);
  const unusableCount = actions.items.length - usableItems.length;

  // --- 今やること(読み上げにも使う) ---
  let message: string;
  if (phase === 'start') {
    message =
      usableItems.length > 0
        ? 'サイコロを振って、進む駅を決めましょう。アイテムは振る前に使えます。'
        : 'サイコロを振って、進む駅を決めましょう。';
  } else if (phase === 'rolling') {
    message = 'サイコロを振っています…';
  } else if (phase === 'choose') {
    const distance = isMoveAdjusted(G) ? `移動 ${G.lastDiceRoll}歩` : `出目 ${G.lastDiceRoll} `;
    message = selectedStationName
      ? `${selectedStationName}を選んでいます。よければ「移動する」で確定します。`
      : `${distance}で行ける駅は ${G.reachableStationIds.length}駅です。`;
  } else if (phase === 'moving') {
    // 残りの駅数は進み具合の表示に出す(読み上げが1駅ごとに繰り返されないよう、案内文には入れない)
    message = `${travel?.toStationName ?? '行き先'}へ移動しています。途中の駅では何も起きません。`;
  } else if (player?.status.bankrupt) {
    // 到着時の支払いなどで手番の途中に破産した(ターン終了だけができる)
    message = `${player.name}は破産して脱落しました。「ターン終了」で次のプレイヤーへ進みます。`;
  } else {
    const todo = [
      purchasable.length > 0 ? '物件を買う' : null,
      atShop ? 'ショップで買い物をする' : null,
    ].filter((t): t is string => t !== null);
    message = `${station?.name ?? ''}に到着しました。${
      todo.length > 0 ? `${todo.join('・')}なら今のうちに。` : ''
    }済んだら「ターン終了」へ。`;
  }

  // --- 主な操作 ---
  const endTurnButton: MainButton = {
    slot: 'end',
    label: 'ターン終了',
    icon: 'chevronRight',
    iconAfter: true,
    onClick: onEndTurn,
    availability: actions.endTurn,
  };
  let buttons: MainButton[];
  if (phase === 'start') {
    buttons = [
      {
        slot: 'main',
        label: 'サイコロを振る',
        icon: 'dice',
        onClick: onRoll,
        availability: actions.roll,
      },
      endTurnButton,
    ];
  } else if (phase === 'rolling') {
    buttons = [
      {
        slot: 'main',
        label: 'スキップ',
        icon: 'chevronRight',
        iconAfter: true,
        onClick: onSkipRoll,
        availability: { available: true },
        quiet: true,
      },
      endTurnButton,
    ];
  } else if (phase === 'moving') {
    buttons = [
      {
        slot: 'main',
        label: 'スキップ',
        icon: 'chevronRight',
        iconAfter: true,
        onClick: () => onSkipTravel?.(),
        availability: { available: true },
        quiet: true,
      },
      // 到着は決まっているが、駒が着くまでは到着後の操作(ターン終了)を受け付けない
      {
        ...endTurnButton,
        availability: { available: false, reason: '到着してから、ターンを終了できます' },
      },
    ];
  } else if (phase === 'choose') {
    buttons = [
      {
        slot: 'main',
        label: selectedStationName ? `${selectedStationName}に移動する` : '移動する',
        icon: 'train',
        onClick: onConfirmMove,
        availability: !actions.move.available
          ? actions.move
          : selectedStationName
            ? { available: true }
            : { available: false, reason: '盤面の青い輪か一覧から行き先を選ぶと、移動できます' },
      },
      endTurnButton,
    ];
  } else {
    buttons = [endTurnButton];
  }
  // 最初の「できない」操作の理由を、ボタンの下に文字で出す(押せない理由が分かるように)
  const blocked = buttons.find((b) => !b.availability.available);
  const hint =
    phase === 'rolling'
      ? 'サイコロの皿か「スキップ」を押すと、すぐに出目を確定します'
      : phase === 'moving'
        ? '「スキップ」を押すと、すぐに到着します'
        : blocked && !blocked.availability.available
          ? blocked.availability.reason
          : undefined;

  // --- その場でできる操作(アイテム・パネルへの移動) ---
  const chips: ReactNode[] = [];
  const itemChip = (item: ItemActionAvailability) => (
    <button
      key={item.instanceId}
      type="button"
      className="button-chip button-chip--item"
      onClick={() => onUseItem(item.instanceId)}
      aria-disabled={locked || undefined}
    >
      <ItemIcon definition={item.definition} size={16} />
      {itemActionLabel(item)}
    </button>
  );
  if (phase === 'choose') {
    chips.push(
      <button key="list" type="button" className="button-chip" onClick={() => onOpenTab('move')}>
        <Icon name="train" size={15} />
        一覧で比べる
      </button>,
      <button key="map" type="button" className="button-chip" onClick={onShowNearDestination}>
        <Icon name="flag" size={15} />
        目的地の近くを見る
      </button>,
    );
  }
  const retired = !!player?.status.bankrupt;
  if (phase === 'arrived' && propertiesHere.length > 0 && !retired) {
    chips.push(
      <button
        key="property"
        type="button"
        className="button-chip"
        onClick={() => onOpenTab('property')}
      >
        <Icon name="building" size={15} />
        この駅の物件 {propertiesHere.length}件
        {purchasable.length > 0 ? (
          <span className="chip-count">買える {purchasable.length}</span>
        ) : unowned.length > 0 ? (
          <span className="chip-count chip-count--muted">未所有 {unowned.length}</span>
        ) : null}
      </button>,
    );
  }
  if (phase === 'arrived' && atShop && !retired) {
    chips.push(
      <button key="shop" type="button" className="button-chip" onClick={() => onOpenTab('items')}>
        <Icon name="bag" size={15} />
        ショップを開く
      </button>,
    );
  }
  if (pendingTrade && phase !== 'rolling' && phase !== 'moving') {
    chips.push(
      <button
        key="trade"
        type="button"
        className="button-chip button-chip--alert"
        onClick={() => onOpenTab('trade')}
        title={`${pendingTrade.fromName}から${pendingTrade.toName}への取引の提案。${pendingTrade.toName}が受諾か拒否を選びます`}
      >
        <Icon name="exchange" size={15} />
        取引の提案 {pendingTrade.fromName}→{pendingTrade.toName}
      </button>,
    );
  }
  if (phase !== 'rolling' && phase !== 'moving') {
    chips.push(...usableItems.map(itemChip));
    if (unusableCount > 0) {
      chips.push(
        <button
          key="items"
          type="button"
          className="button-chip button-chip--quiet"
          onClick={() => onOpenTab('items')}
          title="今は使えないアイテム。使えるタイミングはアイテムのパネルで確かめられます"
        >
          <Icon name="bag" size={15} />
          {usableItems.length > 0 ? `ほかのアイテム ${unusableCount}` : `アイテム ${unusableCount}`}
        </button>,
      );
    }
  }

  return (
    <section
      className={`action-dock action-dock--${phase}`}
      aria-label="手番の操作"
      style={{ '--player-color': playerColor(currentPlayerId) } as CSSProperties}
    >
      <div className="action-dock-head">
        <div className="action-dock-title">
          <PlayerPieceIcon playerId={currentPlayerId} size={28} />
          {player?.name} の手番
        </div>
        <ol className="turn-steps" aria-label="手番の進み具合">
          {TURN_STEPS.map((s, i) => (
            <li
              key={s.id}
              className={i === stepIndex ? 'is-current' : i < stepIndex ? 'is-done' : undefined}
              aria-current={i === stepIndex ? 'step' : undefined}
            >
              {s.label}
            </li>
          ))}
        </ol>
      </div>
      <div className="action-dock-body">
        <DiceTray
          rolls={G.lastDiceRolls}
          steps={G.lastDiceRoll}
          rollKey={G.diceRollCount}
          rolling={phase === 'rolling'}
          timing={rollTiming}
          onSkip={onSkipRoll}
          size={G.lastDiceRolls.length >= 3 ? 34 : 40}
        />
        <div className="action-dock-main">
          <p className="action-dock-message" aria-live="polite">
            <span className="visually-hidden">{player?.name} の手番。</span>
            {message}
          </p>
          {phase === 'moving' && travel && <TravelMeter {...travel} />}
          {hint && (
            <p className="action-dock-hint">
              <Icon name="info" size={13} />
              {hint}
            </p>
          )}
          {chips.length > 0 && <div className="action-dock-context">{chips}</div>}
        </div>
        <div className="action-dock-controls">
          <div className="action-dock-buttons">
            {buttons.map((b) => {
              const available = b.availability.available;
              // 最初に押せる操作を強調する(スキップは除く)
              const primary =
                available &&
                !b.quiet &&
                b === buttons.find((x) => x.availability.available && !x.quiet);
              const arming = available && !b.quiet && locked;
              return (
                <button
                  key={b.slot}
                  type="button"
                  className={`${primary ? 'button-primary' : 'button-quiet'}${arming ? ' is-arming' : ''}`}
                  onClick={b.onClick}
                  disabled={!available}
                  aria-disabled={arming || undefined}
                  title={available ? undefined : b.availability.reason}
                >
                  {!b.iconAfter && <Icon name={b.icon} />}
                  {b.label}
                  {b.iconAfter && <Icon name={b.icon} />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/** 移動の進み具合(1駅を1つの目盛りで示し、残りの駅数を添える) */
function TravelMeter({ steps, step }: { steps: number; step: number }) {
  const remaining = Math.max(0, steps - step);
  return (
    <div className="travel-meter">
      <span
        className="travel-meter-track"
        role="progressbar"
        aria-label="移動の進み具合"
        aria-valuemin={0}
        aria-valuemax={steps}
        aria-valuenow={step}
        aria-valuetext={`${steps}駅のうち${step}駅進んだ`}
      >
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={i < step ? 'is-done' : undefined} />
        ))}
      </span>
      <span className="travel-meter-label" aria-hidden="true">
        {remaining > 0 ? `あと${remaining}駅` : '到着'}
      </span>
    </div>
  );
}
