import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameState, PropertyId } from '../../game/types';
import { SALE_PERCENT } from '../../game/rules/holdings';
import { previewSale } from '../../game/rules/sales';
import { formatMoney } from '../constants';
import { describeSynergyChange } from './synergy';

interface SaleDialogProps {
  G: GameState;
  locked: boolean;
  onCancel: () => void;
  onConfirm: (ids: PropertyId[]) => void;
}

export function SaleDialog({ G, locked, onCancel, onConfirm }: SaleDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<PropertyId[]>([]);
  const payment = G.pendingPayment;
  const playerId = payment?.playerId ?? G.currentPlayerId;
  const preview = useMemo(() => previewSale(G, playerId, ids), [G, playerId, ids]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);
  if (!preview) return null;
  const { before, quotes, proceeds, shortfall } = preview;
  const playerName = G.players.find((p) => p.id === playerId)?.name;
  const metrics = [
    ['現金', before.cash, preview.cashAfter],
    ['総資産', before.netWorth, preview.netWorthAfter],
    ['年換算収益', before.annualIncome, preview.annualIncomeAfter],
    ['3月末の入金見込み', before.expectedPayout, preview.expectedPayoutAfter],
  ] as const;

  return (
    <dialog
      ref={dialog}
      className="sale-dialog"
      aria-labelledby="sale-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!payment) onCancel();
      }}
    >
      <header>
        <h2 id="sale-title">
          {payment ? '緊急売却' : '物件売却'} <small>{playerName}</small>
        </h2>
        {payment && (
          <p>
            {payment.description} に {formatMoney(payment.amount)} 必要です。現金{' '}
            {formatMoney(before.cash)} と合わせて支払える物件を選んでください。
          </p>
        )}
        <p>
          評価額と現在の物件価格の低い方の {SALE_PERCENT[preview.mode]}%
          が手取りです。売却した物件は未所有に戻ります。
        </p>
      </header>
      <div className="sale-options">
        {quotes.map(({ property, station, value, priceToSell, income }) => (
          <label key={property.id}>
            <input
              type="checkbox"
              checked={ids.includes(property.id)}
              onChange={(e) =>
                setIds(
                  e.target.checked ? [...ids, property.id] : ids.filter((id) => id !== property.id),
                )
              }
            />
            <span>
              {property.name}
              <small>
                {station.name} ・ 評価額 {formatMoney(value)} ・ 年 {formatMoney(income)}
              </small>
            </span>
            <strong>{formatMoney(priceToSell)}</strong>
          </label>
        ))}
      </div>
      <section className="sale-preview" aria-live="polite">
        <h3>
          手取り {formatMoney(proceeds)}
          {shortfall > 0 && <span>不足 {formatMoney(shortfall)}</span>}
        </h3>
        <p>{payment ? '売却・支払い後' : '売却後'}の見込み</p>
        <dl>
          {metrics.map(([label, from, to]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {formatMoney(from)} → {to === null ? '支払い未確定' : formatMoney(to)}
              </dd>
            </div>
          ))}
        </dl>
        <p>確定済みの未入金収益 {formatMoney(before.accruedIncome)} は売却後も残ります。</p>
        {preview.synergyChanges.map((c) => (
          <p key={`${c.playerId}:${c.kind}:${c.id}`}>{describeSynergyChange(G, c).text}</p>
        ))}
        {preview.cancelOffer && <p>選んだ物件を含むトレードの提案は取り消されます。</p>}
      </section>
      <footer>
        {!payment && (
          <button type="button" onClick={onCancel}>
            やめる
          </button>
        )}
        <button
          type="button"
          className="button-primary"
          disabled={locked || !preview.canConfirm}
          onClick={() => onConfirm(ids)}
        >
          {ids.length}件を売却{payment ? 'して支払う' : 'する'}
        </button>
      </footer>
    </dialog>
  );
}
