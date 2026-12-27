import type { CSSProperties } from 'react';
import { isItemUsableNow } from '../game/rules/items';
import { sampleItems } from '../game/sampleData';
import type { GameState, TurnStage } from '../game/types';
import { playerColor } from './constants';
import { DiceFace } from './DiceFace';
import { Icon } from './Icon';
import type { SideTab } from './SidePanel';

interface ActionDockProps {
  G: GameState;
  currentPlayerId: string;
  onRoll: () => void;
  /** 移動先として選んでいる候補の駅名(未選択なら undefined) */
  selectedStationName?: string;
  /** 選んでいる候補への移動を確定する */
  onConfirmMove: () => void;
  onEndTurn: () => void;
  onOpenTab: (tab: SideTab) => void;
  onShowResult: () => void;
}

const STEPS: { stage: TurnStage; label: string }[] = [
  { stage: 'idle', label: 'サイコロ' },
  { stage: 'awaitingDestination', label: '移動先' },
  { stage: 'arrived', label: '到着後の行動' },
];

/** 手番の操作部(画面右下)。今やることを1行で示し、主な操作ボタンを置く */
export function ActionDock({
  G,
  currentPlayerId,
  onRoll,
  selectedStationName,
  onConfirmMove,
  onEndTurn,
  onOpenTab,
  onShowResult,
}: ActionDockProps) {
  const player = G.players.find((p) => p.id === currentPlayerId);
  const station = G.map.stations.find((s) => s.id === player?.currentStationId);

  if (G.gameOver) {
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

  const stage = G.turnStage;
  const stepIndex = STEPS.findIndex((s) => s.stage === stage);
  const propertiesHere = G.properties.filter((p) => p.stationId === station?.id);
  const buyable = propertiesHere.filter((p) => p.ownerPlayerId === null);
  const usableItems =
    player?.inventory.filter((i) => {
      const definition = sampleItems.find((d) => d.id === i.itemId);
      return definition !== undefined && isItemUsableNow(definition, stage);
    }).length ?? 0;

  let message: string;
  if (stage === 'idle') message = 'サイコロを振って、進む駅を決めましょう。';
  else if (stage === 'awaitingDestination')
    message = selectedStationName
      ? `${selectedStationName}を選んでいます。よければ「移動する」で確定します。`
      : `青い輪の駅(${G.reachableStationIds.length}駅)から移動先を選び、着いたときの情報を確かめましょう。`;
  else message = `${station?.name ?? ''}に到着しました。`;

  return (
    <section
      className="action-dock"
      aria-label="手番の操作"
      style={{ '--player-color': playerColor(currentPlayerId) } as CSSProperties}
    >
      <div className="action-dock-head">
        <div className="action-dock-title">
          <span className="player-token-badge" aria-hidden="true">
            {Number(currentPlayerId) + 1}
          </span>
          {player?.name} の手番
        </div>
        <ol className="turn-steps" aria-label="手番の進み具合">
          {STEPS.map((s, i) => (
            <li
              key={s.stage}
              className={i === stepIndex ? 'is-current' : i < stepIndex ? 'is-done' : undefined}
              aria-current={i === stepIndex ? 'step' : undefined}
            >
              {s.label}
            </li>
          ))}
        </ol>
      </div>
      <div className="action-dock-body">
        <div className="dice-tray" aria-label="サイコロの出目">
          {G.lastDiceRolls.length > 0 ? (
            G.lastDiceRolls.map((value, i) => <DiceFace key={i} value={value} />)
          ) : (
            <DiceFace value={null} />
          )}
          {G.lastDiceRolls.length > 1 && <span className="dice-total">計 {G.lastDiceRoll}</span>}
        </div>
        <div className="action-dock-main">
          <p className="action-dock-message" aria-live="polite">
            {message}
          </p>
          <div className="action-dock-context">
            {stage === 'arrived' && propertiesHere.length > 0 && (
              <button type="button" className="button-chip" onClick={() => onOpenTab('property')}>
                <Icon name="building" size={15} />
                この駅の物件 {propertiesHere.length}件
                {buyable.length > 0 && <span className="chip-count">未所有 {buyable.length}</span>}
              </button>
            )}
            {stage === 'arrived' && station?.stationType === 'shop' && (
              <button type="button" className="button-chip" onClick={() => onOpenTab('items')}>
                <Icon name="bag" size={15} />
                ショップを開く
              </button>
            )}
            {stage === 'awaitingDestination' && (
              <button type="button" className="button-chip" onClick={() => onOpenTab('move')}>
                <Icon name="train" size={15} />
                候補を一覧で比べる
              </button>
            )}
            {usableItems > 0 && (
              <button type="button" className="button-chip" onClick={() => onOpenTab('items')}>
                <Icon name="bag" size={15} />
                使えるアイテム {usableItems}
              </button>
            )}
          </div>
        </div>
        <div className="action-dock-buttons">
          {stage === 'awaitingDestination' ? (
            <button
              type="button"
              className={selectedStationName ? 'button-primary' : 'button-quiet'}
              onClick={onConfirmMove}
              disabled={!selectedStationName}
              title={selectedStationName ? undefined : '先に移動先の候補を選んでください'}
            >
              <Icon name="train" />
              {selectedStationName ? `${selectedStationName}に移動する` : '移動する'}
            </button>
          ) : (
            <button
              type="button"
              className={stage === 'idle' ? 'button-primary' : 'button-quiet'}
              onClick={onRoll}
              disabled={stage !== 'idle'}
            >
              <Icon name="dice" />
              サイコロを振る
            </button>
          )}
          <button
            type="button"
            className={stage === 'arrived' ? 'button-primary' : 'button-quiet'}
            onClick={onEndTurn}
            disabled={stage !== 'arrived'}
          >
            ターン終了
            <Icon name="chevronRight" />
          </button>
        </div>
      </div>
    </section>
  );
}
