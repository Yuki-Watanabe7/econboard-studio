import { useEffect, useState, type CSSProperties } from 'react';
import type { SettlementRecord } from '../../game/types';
import { PlayerPieceIcon } from '../art/PlayerPiece';
import { formatMoney, playerColor } from '../constants';
import type { MotionLevel } from '../turn/motion';
import { growthRate, settlementLabel } from './growth';
import { formatSignedMoney } from './results';

function useProgress(motion: MotionLevel) {
  const [progress, setProgress] = useState(() =>
    motion === 'off' ||
    typeof window === 'undefined' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      ? 1
      : 0,
  );
  useEffect(() => {
    if (motion === 'off' || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
      return;
    const started = performance.now();
    const duration = motion === 'short' ? 360 : 720;
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = Math.min(1, Math.max(0, now - started) / duration);
      setProgress(1 - (1 - elapsed) ** 3);
      if (elapsed < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [motion]);
  return motion === 'off' ? 1 : progress;
}

interface StatementProps {
  previous: SettlementRecord;
  current: SettlementRecord;
  names: Map<string, string>;
  live?: boolean;
  motion?: MotionLevel;
}

export function Statement({
  previous,
  current,
  names,
  live = false,
  motion = 'off',
}: StatementProps) {
  const progress = useProgress(motion);
  const max = Math.max(1, ...current.ranking.map((p) => p.netWorth));
  return (
    <div className="statement">
      {!live && (
        <div className="statement-head">
          <strong>{settlementLabel(current)}の決算</strong>
          <span>{previous.year ? '前期' : '開始時'}との比較</span>
        </div>
      )}
      <table aria-label="総資産ランキング">
        <thead>
          <tr>
            <th>順位・変動</th>
            <th>総資産</th>
            <th>増減額・率</th>
            <th>物件収益入金</th>
          </tr>
        </thead>
        <tbody>
          {current.ranking.map((entry) => {
            const { playerId, rank, bankrupt, netWorth, income } = entry;
            const prior = previous.ranking.find((p) => p.playerId === playerId)!;
            const change = netWorth - prior.netWorth;
            const direction = change > 0 ? 'up' : change < 0 ? 'down' : undefined;
            const movement = prior.rank - rank;
            const tied = current.ranking.some((p) => p !== entry && p.rank === rank);
            return (
              <tr
                key={playerId}
                style={{ '--player-color': playerColor(playerId) } as CSSProperties}
              >
                <th scope="row">
                  <span className="statement-rank">
                    <PlayerPieceIcon playerId={playerId} retired={bankrupt} size={22} />
                    {tied && '同率'}
                    {rank}位
                    {movement !== 0 && (
                      <b data-trend={movement > 0 ? 'up' : 'down'}>
                        {movement > 0 ? '↑' : '↓'}
                        {Math.abs(movement)}
                      </b>
                    )}
                  </span>
                  <small>
                    {names.get(playerId) ?? playerId}
                    {bankrupt && '・破産'}
                  </small>
                </th>
                <td>
                  <small>{formatMoney(prior.netWorth)} →</small>
                  <strong>{formatMoney(netWorth)}</strong>
                  <i
                    aria-hidden="true"
                    style={{ width: `${(Math.max(0, netWorth) / max) * 100}%` }}
                  />
                </td>
                <td data-trend={direction}>
                  <strong aria-hidden="true">
                    {formatSignedMoney(Math.round(change * progress))}
                  </strong>
                  <span className="visually-hidden">増減 {formatSignedMoney(change)}</span>
                  <small>{growthRate(prior.netWorth, netWorth)}</small>
                </td>
                <td>{formatMoney(income)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>物件収益は毎月の総資産に計上済み。入金時は現金に移ります。</p>
      {!current.early && !live && (
        <p>続行時は翌4月の価格改定と効果の失効を反映。最終年は3月末で確定します。</p>
      )}
      {current.early && <p>途中終了のため、入金は前月末の確定分までです。</p>}
    </div>
  );
}

/** 年ごとの棒は全期間・全員共通の縮尺。各年を押すと確定値を読める。 */
export function SettlementHistory({
  history,
  names,
}: {
  history: SettlementRecord[];
  names: Map<string, string>;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const index = selected ?? history.length - 1;
  const max = Math.max(1, ...history.flatMap((s) => s.ranking.map((p) => p.netWorth)));
  return (
    <div className="statement-history">
      <div className="statement-key">
        {history[0].ranking.map(({ playerId }) => (
          <span key={playerId}>
            <i style={{ background: playerColor(playerId) }} />
            {names.get(playerId)}
          </span>
        ))}
      </div>
      <div className="statement-years" role="group" aria-label="総資産の推移">
        {history.map((record, i) => (
          <button
            key={record.year}
            type="button"
            disabled={!record.year}
            aria-pressed={index === i}
            onClick={() => setSelected(i)}
          >
            <span className="statement-bars" aria-hidden="true">
              {history[0].ranking.map(({ playerId }) => {
                const entry = record.ranking.find((p) => p.playerId === playerId)!;
                return (
                  <i
                    key={playerId}
                    style={{
                      background: playerColor(playerId),
                      height: `${(Math.max(0, entry.netWorth) / max) * 100}%`,
                    }}
                  />
                );
              })}
            </span>
            {record.year ? `${record.year}年目` : '開始時'}
            {record.early && '・終了'}
          </button>
        ))}
      </div>
      <Statement previous={history[index - 1]} current={history[index]} names={names} />
    </div>
  );
}
