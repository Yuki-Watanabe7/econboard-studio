import { useState, type CSSProperties } from 'react';
import { appraiseProperty, type PlayerHoldings } from '../game/rules/holdings';
import {
  checkTradeProposal,
  type PendingTradeActions,
  type TradeActions,
} from '../game/rules/turnActions';
import type { EconomicEvent, GameState, PropertyId } from '../game/types';
import { CategoryIcon, CategoryTile } from './art/CategoryArt';
import { PlayerTag } from './art/PlayerPiece';
import { TRADE_STEP, buyoutPresets, parseAmount } from './assets/assets';
import { ModifierTags } from './assets/PropertyFacts';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';

export interface TradeOfferDraft {
  toPlayerId: string;
  offeredCash: number;
  requestedCash: number;
  offeredPropertyIds: PropertyId[];
  requestedPropertyIds: PropertyId[];
}

interface TradePanelProps {
  /** 画面に見せている状態 */
  G: GameState;
  currentPlayerId: string;
  /** 提案・受諾・拒否ができるか(rules/turnActions.ts の getTradeActions) */
  trade: TradeActions;
  /** 全プレイヤーの保有資産(提案できる相手の物件を並べるのに使う) */
  holdings: PlayerHoldings[];
  economicEvents: EconomicEvent[];
  /** 連打を防ぐため操作を受け付けない間は true(押しても捨てられる) */
  locked?: boolean;
  onCreateOffer: (input: TradeOfferDraft) => void;
  onAccept: (offerId: string) => void;
  onReject: (offerId: string) => void;
}

/**
 * トレードのパネル。未解決の提案があれば、その内容(誰が何を渡すか・評価額との比較・期限)と受諾/拒否を出す。
 * なければ「他のプレイヤーの物件を現金で買い取る提案」を、相手の物件を選ぶ → 金額を決める → 提案する、の順に作る。
 * 提案・受諾ができるか(できない理由)はルール層の判定(getTradeActions / checkTradeProposal)を使う。
 * ローカルの1画面共有プレイのため、受諾・拒否は提案された側のプレイヤーがこの画面で行う。
 */
export function TradePanel(props: TradePanelProps) {
  const { trade } = props;
  if (trade.pending) {
    return <PendingOffer {...props} pending={trade.pending} />;
  }
  return <BuyoutForm {...props} />;
}

function PendingOffer({
  G,
  pending,
  economicEvents,
  locked = false,
  onAccept,
  onReject,
}: TradePanelProps & { pending: PendingTradeActions }) {
  const { offer, accept, reject, turnsLeft } = pending;
  const from = G.players.find((p) => p.id === offer.fromPlayerId);
  const to = G.players.find((p) => p.id === offer.toPlayerId);
  const requestedValue = offer.requestedPropertyIds.reduce(
    (sum, id) => sum + (appraiseProperty(G, id)?.value ?? 0),
    0,
  );
  const isBuyout =
    offer.offeredPropertyIds.length === 0 &&
    offer.requestedCash === 0 &&
    offer.requestedPropertyIds.length > 0 &&
    requestedValue > 0;
  const ratio = isBuyout ? Math.round((offer.offeredCash / requestedValue) * 100) : null;

  const side = (cash: number, propertyIds: PropertyId[]) => (
    <ul className="trade-goods">
      {cash > 0 && (
        <li className="trade-good trade-good--cash">
          <Icon name="coin" size={18} />
          <span className="trade-good-name">現金</span>
          <strong>{formatMoney(cash)}</strong>
        </li>
      )}
      {propertyIds.map((id) => {
        const a = appraiseProperty(G, id);
        if (!a) return null;
        return (
          <li key={id} className="trade-good">
            <CategoryTile category={a.property.category} size={32} />
            <div className="trade-good-name">
              {a.property.name}
              <span className="figure-note">
                {a.station.name} ・ 評価額 {formatMoney(a.value)} ・ 3月末まで{' '}
                {formatMoney(a.forecast)}
              </span>
              <ModifierTags appraisal={a} economicEvents={economicEvents} compact />
            </div>
          </li>
        );
      })}
      {cash === 0 && propertyIds.length === 0 && <li className="muted">なし</li>}
    </ul>
  );

  return (
    <section className="sheet-section trade-offer" aria-label="取引の提案">
      <h3>
        <Icon name="exchange" size={16} />
        取引の提案
        <span className="sheet-count">あと{turnsLeft}手番有効</span>
      </h3>
      <p className="trade-parties">
        {from && <PlayerTag playerId={from.id} name={from.name} />}
        <span className="muted">から</span>
        {to && <PlayerTag playerId={to.id} name={to.name} />}
        <span className="muted">への提案</span>
      </p>
      <div className="trade-sides">
        <div
          className="trade-side"
          style={from ? ({ '--player-color': playerColor(from.id) } as CSSProperties) : undefined}
        >
          <h4>{from?.name} が渡す</h4>
          {side(offer.offeredCash, offer.offeredPropertyIds)}
        </div>
        <span className="trade-swap" aria-hidden="true">
          <Icon name="exchange" size={18} />
        </span>
        <div
          className="trade-side"
          style={to ? ({ '--player-color': playerColor(to.id) } as CSSProperties) : undefined}
        >
          <h4>{to?.name} が渡す</h4>
          {side(offer.requestedCash, offer.requestedPropertyIds)}
        </div>
      </div>
      {ratio !== null && (
        <p className="trade-compare">
          提示額は物件の評価額 {formatMoney(requestedValue)} の <strong>{ratio}%</strong>
          {ratio > 100
            ? `(${formatMoney(offer.offeredCash - requestedValue)} 上乗せ)`
            : ratio < 100
              ? `(${formatMoney(requestedValue - offer.offeredCash)} 下回る)`
              : ''}
        </p>
      )}
      <div className="trade-decide">
        <p>
          <strong>{to?.name}</strong>{' '}
          が受けるかを決めます。受諾すると、すぐに現金と物件が入れ替わります。
        </p>
        <div className="button-row">
          <button
            type="button"
            className={`button-primary ${accept.available && locked ? 'is-arming' : ''}`}
            disabled={!accept.available}
            aria-disabled={(accept.available && locked) || undefined}
            onClick={() => onAccept(offer.id)}
          >
            <Icon name="check" size={16} />
            {to?.name}: 受諾する
          </button>
          <button
            type="button"
            className="button-secondary"
            disabled={!reject.available}
            aria-disabled={(reject.available && locked) || undefined}
            onClick={() => onReject(offer.id)}
          >
            <Icon name="close" size={16} />
            {to?.name}: 拒否する
          </button>
        </div>
        {!accept.available && (
          <p className="action-reason">
            <Icon name="info" size={13} />
            受諾できません — {accept.reason}
          </p>
        )}
      </div>
    </section>
  );
}

function BuyoutForm({
  G,
  currentPlayerId,
  trade,
  holdings,
  economicEvents,
  locked = false,
  onCreateOffer,
}: TradePanelProps) {
  const [targetId, setTargetId] = useState<PropertyId | null>(null);
  const [amountText, setAmountText] = useState('');
  const player = G.players.find((p) => p.id === currentPlayerId);
  if (!player) return null;

  if (!trade.propose.available) {
    return (
      <section className="sheet-section">
        <h3>買い取りの提案</h3>
        <p className="action-reason">
          <Icon name="info" size={13} />
          {trade.propose.reason}
        </p>
      </section>
    );
  }

  const others = holdings.filter(
    (h) => h.playerId !== currentPlayerId && !h.bankrupt && h.properties.length > 0,
  );
  const target = others.flatMap((h) => h.properties).find((a) => a.property.id === targetId);
  const amount = parseAmount(amountText);
  const draft: TradeOfferDraft | null = target
    ? {
        toPlayerId: target.property.ownerPlayerId!,
        offeredCash: amount ?? 0,
        requestedCash: 0,
        offeredPropertyIds: [],
        requestedPropertyIds: [target.property.id],
      }
    : null;
  const check = !draft
    ? { available: false as const, reason: '買い取りたい物件を選んでください' }
    : amount === null
      ? { available: false as const, reason: '提示額を入力してください' }
      : checkTradeProposal(G, draft);
  const nameOf = (id: string) => G.players.find((p) => p.id === id)?.name ?? id;

  const choose = (propertyId: PropertyId, value: number) => {
    setTargetId(propertyId);
    setAmountText(String(Math.ceil(value / TRADE_STEP) * TRADE_STEP));
  };
  const step = (delta: number) =>
    setAmountText(String(Math.max(0, Math.round((amount ?? 0) + delta))));

  return (
    <section className="sheet-section trade-form" aria-label="買い取りの提案">
      <h3>
        買い取りの提案
        <span className="sheet-count">所持金 {formatMoney(player.cash)}</span>
      </h3>
      <p className="trade-intro">
        他のプレイヤーの物件を、現金で譲ってもらう提案をします。相手が受諾すると今月末の収益は買い手に入り、前月までの収益は売り手に残ります。
      </p>
      {others.length === 0 ? (
        <p className="muted">他のプレイヤーが物件を持つと、買い取りを提案できます。</p>
      ) : (
        <>
          <h4 className="trade-step">
            <span>1</span>買い取りたい物件
          </h4>
          {others.map((h) => (
            <div key={h.playerId} className="trade-owner">
              <PlayerTag playerId={h.playerId} name={nameOf(h.playerId)} suffix=" の物件" />
              <ul className="trade-targets">
                {h.properties.map((a) => {
                  const selected = a.property.id === targetId;
                  return (
                    <li key={a.property.id}>
                      <button
                        type="button"
                        className={`trade-target ${selected ? 'is-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => choose(a.property.id, a.value)}
                      >
                        <CategoryIcon category={a.property.category} size={16} />
                        <span className="trade-target-name">
                          {a.property.name}
                          <span className="figure-note">{a.station.name}</span>
                        </span>
                        <span className="trade-target-figures">
                          {formatMoney(a.value)}
                          <span className="figure-note">3月末まで {formatMoney(a.forecast)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          {target && (
            <>
              <h4 className="trade-step">
                <span>2</span>提示額
              </h4>
              <div className="trade-amount">
                <button
                  type="button"
                  className="button-secondary button-small"
                  onClick={() => step(-TRADE_STEP)}
                  aria-label={`${TRADE_STEP}G 減らす`}
                >
                  <Icon name="minus" size={14} />
                </button>
                <label className="trade-amount-input">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={TRADE_STEP}
                    value={amountText}
                    onChange={(e) => setAmountText(e.target.value)}
                    aria-label="提示額(G)"
                  />
                  G
                </label>
                <button
                  type="button"
                  className="button-secondary button-small"
                  onClick={() => step(TRADE_STEP)}
                  aria-label={`${TRADE_STEP}G 増やす`}
                >
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <div className="trade-presets" role="group" aria-label="提示額の目安">
                {buyoutPresets(target.value, player.cash).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`button-chip ${amount === preset.amount ? 'is-selected' : ''}`}
                    aria-pressed={amount === preset.amount}
                    onClick={() => setAmountText(String(preset.amount))}
                  >
                    {preset.label} {formatMoney(preset.amount)}
                  </button>
                ))}
              </div>
              <ModifierTags appraisal={target} economicEvents={economicEvents} />
            </>
          )}

          <div className="trade-summary">
            {target && amount !== null && (
              <p>
                <strong>{nameOf(target.property.ownerPlayerId!)}</strong> に「
                {target.property.name}」を <strong>{formatMoney(amount)}</strong>{' '}
                で譲ってもらう提案をします。受諾されるまで現金は減りません。
              </p>
            )}
            <button
              type="button"
              className={`button-primary ${check.available && locked ? 'is-arming' : ''}`}
              disabled={!check.available}
              aria-disabled={(check.available && locked) || undefined}
              // 提案が受け付けられると提案の表示に替わり、このフォームの入力は捨てられる
              // (連打防止で送られなかったときは入力を残す)
              onClick={() => {
                if (draft && check.available) onCreateOffer(draft);
              }}
            >
              <Icon name="exchange" size={16} />
              提案する
            </button>
            {!check.available && (
              <p className="action-reason">
                <Icon name="info" size={13} />
                {check.reason}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
