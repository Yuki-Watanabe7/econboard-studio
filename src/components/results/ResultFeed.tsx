import type { CSSProperties, ReactNode } from 'react';
import type { Player } from '../../game/types';
import { EventArt } from '../art/EventArt';
import { Guide } from '../art/Guide';
import { CategoryTile } from '../art/CategoryArt';
import { ItemTile } from '../art/ItemArt';
import { PlayerPieceIcon } from '../art/PlayerPiece';
import { playerColor } from '../constants';
import { Icon } from '../Icon';
import { visibleRows, type FeedPanel } from './feed';
import { reactionFor } from './reaction';
import { formatSignedMoney, type BalanceChange, type ResultArt, type ResultRow } from './results';
import type { MotionLevel } from '../turn/motion';
import { Statement } from './Settlement';

interface ResultFeedProps {
  motion?: MotionLevel;
  panels: FeedPanel[];
  players: Pick<Player, 'id' | 'name'>[];
  onReveal: (key: string) => void;
  onDismiss: (key: string) => void;
  onPause: (paused: boolean) => void;
  onOpenLog: () => void;
}

function RowArt({ art }: { art: ResultArt }) {
  switch (art.type) {
    case 'event':
      return <EventArt subject={art.subject} signal={art.signal} />;
    case 'item':
      return <ItemTile definition={art.definition} size={40} />;
    case 'category':
      return <CategoryTile category={art.category} size={40} />;
    case 'piece':
      return (
        <span className="result-art-tile">
          <PlayerPieceIcon playerId={art.playerId} retired={art.retired} size={30} />
        </span>
      );
    case 'icon':
      return (
        <span className="result-art-tile">
          <Icon name={art.icon} size={22} />
        </span>
      );
  }
}

function PlayerChip({
  playerId,
  name,
  children,
}: {
  playerId: string;
  name: string;
  children: ReactNode;
}) {
  return (
    <li
      className="result-chip"
      style={{ '--player-color': playerColor(playerId) } as CSSProperties}
    >
      <PlayerPieceIcon playerId={playerId} size={16} />
      <span className="result-chip-name">{name}</span>
      {children}
    </li>
  );
}

function amountClass(amount: number) {
  if (amount > 0) return 'is-gain';
  if (amount < 0) return 'is-loss';
  return undefined;
}

function Celebration() {
  return (
    <svg className="result-stars" viewBox="0 0 80 48" aria-hidden="true">
      <path
        fill="currentColor"
        d="M49 2l3 10 10 3-10 3-3 10-3-10-10-3 10-3zM21 25l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"
      />
      <path fill="none" stroke="currentColor" strokeWidth="3" d="M25 7l4 6m38 11 6-3m-35 9-2 6" />
      <path fill="none" stroke="#61d9cf" strokeWidth="4" d="M11 15l6 2m42 18 4 5" />
    </svg>
  );
}

export function ResultCard({
  row,
  names,
  history = false,
  compact = false,
}: {
  row: ResultRow;
  names: Map<string, string>;
  history?: boolean;
  compact?: boolean;
}) {
  const name = (id: string) => names.get(id) ?? id;
  const live = !history && !compact;
  const reaction = live ? reactionFor(row) : null;
  const art = <RowArt art={row.art} />;
  const saleOrPurchase = row.kind === 'propertyBought' || row.kind === 'propertiesSold';
  const milestone = live ? row.milestone : undefined;
  return (
    <div
      className={`result-row result-row--${row.tone}`}
      data-kind={row.kind}
      data-milestone={milestone}
      data-signal={row.art.type === 'event' ? row.art.signal : undefined}
      data-major={row.art.type === 'event' && row.art.major ? 'true' : undefined}
    >
      {milestone && <Celebration />}
      <span className="result-art" aria-hidden="true">
        {reaction && <Guide {...reaction} />}
        {reaction ? <span className="guide-badge">{art}</span> : art}
      </span>
      <div className="result-body">
        {!history && (
          <>
            <span className="result-kicker">
              {live && row.settlement
                ? row.settlement.previous.year
                  ? '前期との比較'
                  : '開始時との比較'
                : row.kicker}
            </span>
            <strong className="result-title">
              {live && row.settlement ? row.kicker : row.title}
            </strong>
          </>
        )}
        {(!live || !row.settlement) &&
          (history || row.art.type !== 'event') &&
          row.notes.map((note, i) => (
            <p key={i} className="result-note">
              {note}
            </p>
          ))}
        {!history && row.kind === 'economicEvent' && !row.holdings.length && (
          <span className="result-chip-label">対象物件の保有者なし</span>
        )}
        {row.metrics && (
          <ul className="result-tags result-metrics" aria-label="変化">
            {row.metrics.map((text) => (
              <li key={text} className="result-tag">
                {text}
              </li>
            ))}
          </ul>
        )}
        {row.tags.length > 0 && (
          <ul className="result-tags" aria-label="効果">
            {row.tags.map((tag, i) => (
              <li key={i} className={tag.trend ? `result-tag is-${tag.trend}` : 'result-tag'}>
                {tag.text}
              </li>
            ))}
          </ul>
        )}
        {(!live || !row.settlement) && (row.amounts.length > 0 || row.holdings.length > 0) && (
          <ul className="result-chips" aria-label="誰に何が起きたか">
            {row.amounts.map((a, i) => (
              <PlayerChip key={`a${i}`} playerId={a.playerId} name={name(a.playerId)}>
                <span className="result-chip-label">
                  {saleOrPurchase && '現金・'}
                  {a.label}
                </span>
                <strong className={saleOrPurchase ? undefined : amountClass(a.amount)}>
                  {formatSignedMoney(a.amount)}
                </strong>
              </PlayerChip>
            ))}
            {row.holdings.map((h) => (
              <PlayerChip key={`h${h.playerId}`} playerId={h.playerId} name={name(h.playerId)}>
                <span className="result-chip-label">物件{h.propertyCount}件</span>
                {h.netWorthChange !== 0 && (
                  <strong className={amountClass(h.netWorthChange)}>
                    総資産 {formatSignedMoney(h.netWorthChange)}
                  </strong>
                )}
                {h.yieldTrend && (
                  <span>
                    月末の収益率
                    {h.yieldTrend === 'up' ? '上昇' : h.yieldTrend === 'down' ? '低下' : 'に増減'}
                  </span>
                )}
                {!h.yieldTrend && h.netWorthChange === 0 && <span>総資産の変化なし</span>}
              </PlayerChip>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * 操作の結果の帯(盤面の上部)。1回の操作の結果を1枚にまとめ、ルールの順に1行ずつ見せて、しばらくすると消える。
 * 帯を押すと残りの行をすぐに見せ、×で閉じる。指している間は消えない。操作の邪魔はしない(帯の外は押せる)。
 */
export function ResultFeed({
  motion = 'off',
  panels,
  players,
  onReveal,
  onDismiss,
  onPause,
  onOpenLog,
}: ResultFeedProps) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  return (
    <div
      className="result-feed"
      aria-live="polite"
      aria-label="結果"
      onPointerEnter={(event) =>
        event.pointerType !== 'touch' && panels.length > 0 && onPause(true)
      }
      onPointerLeave={() => onPause(false)}
      onFocus={() => onPause(true)}
      onBlur={() => onPause(false)}
    >
      {panels.map((panel, index) => {
        const rows = visibleRows(panel);
        const rest = panel.rows.length - rows.length;
        // 新しい結果が来たら、前の帯は金額と対象を残して小さくする(盤面を覆いすぎない)
        const compact = index < panels.length - 1;
        return (
          <section
            key={panel.key}
            className={`result-panel${compact ? ' result-panel--compact' : ''}`}
            onClick={() => rest > 0 && onReveal(panel.key)}
          >
            <ol className="result-rows">
              {rows.map((row) => (
                <li key={row.logId}>
                  <ResultCard row={row} names={names} compact={compact} />
                  {!compact && row.settlement && (
                    <Statement
                      live
                      {...row.settlement}
                      names={names}
                      motion={rest || panel.rows.length === 1 ? motion : 'off'}
                    />
                  )}
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="result-close"
              aria-label="結果を閉じる"
              title="閉じる"
              onClick={(event) => {
                event.stopPropagation();
                onDismiss(panel.key);
              }}
            >
              <Icon name="close" size={14} />
            </button>
            {rest > 0 ? (
              <button
                type="button"
                className="result-panel-foot result-more result-log-link"
                onFocus={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onReveal(panel.key);
                }}
              >
                ほかに{rest}件… すべて表示
              </button>
            ) : compact ? null : (
              <p className="result-panel-foot">
                <button
                  type="button"
                  className="result-log-link"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenLog();
                  }}
                >
                  <Icon name="news" size={13} />
                  ログで見る
                </button>
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * プレイヤー表示に添える、直前の操作での変化。現金が動いたら現金の増減を、
 * 現金が動かず総資産だけが動いたら(経済イベントの評価額など)総資産の増減を出す。
 */
export function BalanceDelta({ change }: { change: BalanceChange }) {
  const cashMoved = change.cash !== 0;
  const amount = cashMoved ? change.cash : change.netWorth;
  if (amount === 0) return null;
  const text = `${cashMoved ? '' : '総資産 '}${formatSignedMoney(amount)}`;
  const label = `${cashMoved ? '現金' : '総資産'} ${formatSignedMoney(amount)}${
    cashMoved && change.netWorth !== change.cash
      ? `(総資産 ${formatSignedMoney(change.netWorth)})`
      : ''
  }`;
  return (
    <span
      className={`balance-delta ${amount > 0 ? 'is-gain' : 'is-loss'}`}
      title={label}
      aria-label={label}
    >
      {text}
    </span>
  );
}
