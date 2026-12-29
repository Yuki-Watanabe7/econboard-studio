import type { CSSProperties } from 'react';
import type { PlayerHoldings } from '../../game/rules/holdings';
import type { EconomicEvent, GameState, PlayerId, StationId } from '../../game/types';
import { CategoryTile } from '../art/CategoryArt';
import { PlayerPieceIcon } from '../art/PlayerPiece';
import { formatMoney, playerColor } from '../constants';
import { Icon } from '../Icon';
import { assetBar } from './assets';
import { ModifierTags, MoneyGlossary, PriceTrendTag } from './PropertyFacts';
import { HoldingsSynergy, SynergyChip, SynergyGlossary } from './SynergyFacts';

interface HoldingsPanelProps {
  /** 画面に見せている状態 */
  G: GameState;
  /** 全プレイヤーの保有資産と順位(rules/holdings.ts の buildHoldings) */
  holdings: PlayerHoldings[];
  currentPlayerId: string;
  /** 保有物件を見ているプレイヤー */
  selectedPlayerId: PlayerId;
  onSelectPlayer: (playerId: PlayerId) => void;
  /** 保有物件の駅を地図で見る */
  onSell?: () => void;
  onShowStation: (stationId: StationId) => void;
  economicEvents: EconomicEvent[];
}

/**
 * 「資産」パネル。上に全員の順位(総資産を現金・未入金収益・物件の評価額に分けた棒)、下に選んだプレイヤーの
 * 相乗効果(商圏・産業の成立状況)と保有物件(駅・業種・評価額・3月末までの収益・相乗効果・経済イベントの影響)を出す。
 * 物件の駅は地図で確かめられる。
 * 金額はすべてルール層の集計(buildHoldings)のままで、プレイヤー表示の総資産・順位と一致する。
 */
export function HoldingsPanel({
  G,
  holdings,
  currentPlayerId,
  selectedPlayerId,
  onSelectPlayer,
  onShowStation,
  onSell,
  economicEvents,
}: HoldingsPanelProps) {
  const ordered = [...holdings].sort(
    (a, b) => a.rank - b.rank || Number(a.playerId) - Number(b.playerId),
  );
  const maxNetWorth = Math.max(0, ...holdings.map((h) => h.netWorth));
  const selected = holdings.find((h) => h.playerId === selectedPlayerId) ?? holdings[0];
  const nameOf = (id: PlayerId) => G.players.find((p) => p.id === id)?.name ?? id;

  return (
    <div className="holdings">
      <section className="sheet-section">
        <h3>
          順位
          <span className="sheet-count">総資産 = 現金 + 未入金収益 + 評価額</span>
        </h3>
        <ol className="standings" aria-label="総資産の順位">
          {ordered.map((h) => {
            const bar = assetBar(h, maxNetWorth);
            const isSelected = h.playerId === selected?.playerId;
            return (
              <li key={h.playerId}>
                <button
                  type="button"
                  className={`standing ${isSelected ? 'is-selected' : ''} ${h.bankrupt ? 'is-bankrupt' : ''}`}
                  style={{ '--player-color': playerColor(h.playerId) } as CSSProperties}
                  aria-pressed={isSelected}
                  onClick={() => onSelectPlayer(h.playerId)}
                >
                  <span className={`standing-rank ${h.rank === 1 && !h.bankrupt ? 'is-top' : ''}`}>
                    {h.bankrupt ? '脱落' : `${h.rank}位`}
                  </span>
                  <PlayerPieceIcon playerId={h.playerId} retired={h.bankrupt} size={24} />
                  <span className="standing-name">
                    {nameOf(h.playerId)}
                    {h.playerId === currentPlayerId && !G.gameOver && (
                      <span className="turn-pill">手番</span>
                    )}
                  </span>
                  <span className="standing-worth">{formatMoney(h.netWorth)}</span>
                  <span
                    className="standing-bar"
                    aria-hidden="true"
                    title={`現金 ${formatMoney(h.cash)} / 未入金収益 ${formatMoney(h.accruedIncome)} / 物件の評価額 ${formatMoney(h.propertyValue)}`}
                  >
                    <span className="standing-bar-cash" style={{ width: `${bar.cash}%` }} />
                    <span className="standing-bar-income" style={{ width: `${bar.income}%` }} />
                    <span className="standing-bar-property" style={{ width: `${bar.property}%` }} />
                  </span>
                  <span className="standing-detail">
                    現金 {formatMoney(h.cash)} ・ 未入金 {formatMoney(h.accruedIncome)} ・ 物件{' '}
                    {h.properties.length}件 {formatMoney(h.propertyValue)}
                    {h.gapToLeader > 0 && (
                      <span className="standing-gap">首位まで {formatMoney(h.gapToLeader)}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="standings-legend" aria-hidden="true">
          <span className="standing-bar-cash" /> 現金
          <span className="standing-bar-income" /> 未入金収益
          <span className="standing-bar-property" /> 物件の評価額
        </p>
      </section>

      {selected && (
        <section
          className="sheet-section"
          aria-label={`${nameOf(selected.playerId)} の保有物件`}
          style={{ '--player-color': playerColor(selected.playerId) } as CSSProperties}
        >
          <h3>
            <PlayerPieceIcon playerId={selected.playerId} retired={selected.bankrupt} size={20} />
            {nameOf(selected.playerId)} の保有物件
          </h3>
          {onSell && selected.playerId === currentPlayerId && (
            <button type="button" className="button-secondary button-small" onClick={onSell}>
              物件を売却する
            </button>
          )}
          <dl className="holdings-totals">
            <div>
              <dt>未入金収益</dt>
              <dd>{formatMoney(selected.accruedIncome)}</dd>
            </div>
            <div>
              <dt>評価額の合計</dt>
              <dd>{formatMoney(selected.propertyValue)}</dd>
            </div>
            <div>
              <dt>3月入金見込み</dt>
              <dd className="is-income">{formatMoney(selected.expectedPayout)}</dd>
            </div>
          </dl>
          <HoldingsSynergy G={G} holdings={selected} economicEvents={economicEvents} />
          {selected.properties.length === 0 ? (
            <p className="muted">
              {selected.bankrupt
                ? '破産して物件を手放しました。'
                : '現在は物件を持っていません。物件のある駅に着いたら「物件」から買えます。'}
            </p>
          ) : (
            <ul className="holding-list">
              {selected.properties.map((a) => (
                <li key={a.property.id} className="holding">
                  <CategoryTile category={a.property.category} size={36} />
                  <div className="holding-body">
                    <div className="holding-head">
                      <span className="holding-name">{a.property.name}</span>
                      <button
                        type="button"
                        className="holding-station"
                        onClick={() => onShowStation(a.station.id)}
                        title={`${a.station.name}を地図で見る`}
                      >
                        <Icon name="pin" size={12} />
                        {a.station.name}
                      </button>
                    </div>
                    <div className="holding-figures">
                      <span>
                        <span className="figure-label">評価額</span>
                        {formatMoney(a.value)}
                      </span>
                      <span>
                        <span className="figure-label">3月末まで</span>
                        {formatMoney(a.forecast)}
                      </span>
                    </div>
                    <div className="holding-tags">
                      <SynergyChip bonus={a.synergyBonus} />
                      <PriceTrendTag appraisal={a} withLabel />
                      <ModifierTags appraisal={a} economicEvents={economicEvents} compact />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <SynergyGlossary />
          <MoneyGlossary />
        </section>
      )}
    </div>
  );
}
