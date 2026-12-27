import type { CSSProperties } from 'react';
import { buildFinalRanking } from '../game/rules/settlement';
import type { GameState } from '../game/types';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';

interface PlayerSummaryProps {
  G: GameState;
  currentPlayerId: string;
}

/** 全プレイヤーの要約(順位・現在地・現金・総資産・物件数)。常に画面下部に出す */
export function PlayerSummary({ G, currentPlayerId }: PlayerSummaryProps) {
  // 順位は最終順位と同じ規則(同額同順位・破産者は下位)で、現在の総資産から並べる
  const ranks = new Map(buildFinalRanking(G).map((e) => [e.playerId, e.rank]));
  return (
    <ul className="player-cards" aria-label="プレイヤー">
      {G.players.map((player) => {
        const station = G.map.stations.find((s) => s.id === player.currentStationId);
        const bankrupt = player.status.bankrupt;
        const active = !G.gameOver && player.id === currentPlayerId;
        return (
          <li
            key={player.id}
            className={`player-card ${active ? 'player-card--active' : ''} ${bankrupt ? 'player-card--bankrupt' : ''}`}
            style={{ '--player-color': playerColor(player.id) } as CSSProperties}
            aria-current={active ? 'true' : undefined}
          >
            <div className="player-card-head">
              <span className="player-token-badge" aria-hidden="true">
                {Number(player.id) + 1}
              </span>
              <span className="player-card-name">{player.name}</span>
              {active && <span className="turn-pill">手番</span>}
              {bankrupt ? (
                <span className="bankrupt-badge">破産</span>
              ) : (
                <span className="rank-badge">{ranks.get(player.id)}位</span>
              )}
            </div>
            <div className="player-card-location">
              <Icon name="pin" size={13} />
              {bankrupt ? '脱落' : (station?.name ?? '?')}
            </div>
            <dl className="player-card-stats">
              <div>
                <dt>現金</dt>
                <dd>{formatMoney(player.cash)}</dd>
              </div>
              <div>
                <dt>総資産</dt>
                <dd className="net-worth">{formatMoney(player.netWorth)}</dd>
              </div>
              <div>
                <dt>物件</dt>
                <dd>{player.ownedPropertyIds.length}件</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
