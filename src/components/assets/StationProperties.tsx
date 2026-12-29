import { appraiseStationProperties } from '../../game/rules/holdings';
import type { GameState, PlayerId, StationId } from '../../game/types';
import { CategoryIcon } from '../art/CategoryArt';
import { categoryStyle } from '../art/categories';
import { PlayerTag } from '../art/PlayerPiece';
import { formatMoney } from '../constants';
import { summarizeOwnership } from '../map/markers';
import { ForecastTag } from '../EconomicNews';
import { OwnerPip } from './PropertyFacts';

interface StationPropertiesProps {
  /** 画面に見せている状態 */
  G: GameState;
  stationId: StationId;
  /** 所有者の名前から、その人の保有資産を開く */
  onShowHoldings?: (playerId: PlayerId) => void;
}

/**
 * 盤面の駅情報に添える物件の一覧。物件ごとに盤面の玉と同じ色の玉・業種・価格・3月末までの収益・所有者を、
 * 盤面の玉と同じ順に並べる。1つの駅に複数の所有者がいても、どの物件が誰のものかを文字で確かめられる。
 */
export function StationProperties({ G, stationId, onShowHoldings }: StationPropertiesProps) {
  const appraisals = appraiseStationProperties(G, stationId);
  if (appraisals.length === 0) return null;
  const nameOf = (id: PlayerId) => G.players.find((p) => p.id === id)?.name ?? id;
  const summary = summarizeOwnership(
    appraisals.map((a) => a.property.ownerPlayerId),
    nameOf,
  );
  return (
    <div className="station-props">
      <div className="station-props-summary">
        <span className="figure-label">所有状況</span>
        {summary}
      </div>
      <ul className="station-props-list" aria-label="この駅の物件">
        {appraisals.map((a) => {
          const ownerId = a.property.ownerPlayerId;
          return (
            <li key={a.property.id}>
              <OwnerPip ownerId={ownerId} />
              <CategoryIcon
                category={a.property.category}
                label={categoryStyle(a.property.category).label}
                size={15}
                className="station-props-icon"
              />
              <span className="station-props-name">{a.property.name}</span>
              <span className="station-props-figures">
                {formatMoney(a.price)}
                <span className="figure-note">3月末まで {formatMoney(a.forecast)}</span>
              </span>
              <span className="station-props-owner">
                {ownerId ? (
                  onShowHoldings ? (
                    <button
                      type="button"
                      className="owner-link owner-link--small"
                      onClick={() => onShowHoldings(ownerId)}
                      title={`${nameOf(ownerId)}の保有資産を見る`}
                    >
                      <PlayerTag playerId={ownerId} name={nameOf(ownerId)} />
                    </button>
                  ) : (
                    <PlayerTag playerId={ownerId} name={nameOf(ownerId)} />
                  )
                ) : (
                  <span className="muted">未所有</span>
                )}
              </span>
              {a.news && (
                <span className="station-news">
                  <ForecastTag news={a.news} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
