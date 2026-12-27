import type { CSSProperties } from 'react';
import { MAX_INVENTORY_SIZE } from '../game/rules/items';
import { buildFinalRanking } from '../game/rules/settlement';
import { sampleItems } from '../game/sampleData';
import type { GameState, Player } from '../game/types';
import { CategoryIcon } from './art/CategoryArt';
import { categoryStyle, countByCategory } from './art/categories';
import { ItemIcon } from './art/ItemArt';
import { itemArt } from './art/items';
import { pieceStyle } from './art/pieces';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';

interface PlayerSummaryProps {
  G: GameState;
  currentPlayerId: string;
}

/** 集めた物件(業種の絵柄と件数)と所持アイテム(絵柄と空き枠)を1行で見せる */
function Collection({ G, player }: { G: GameState; player: Player }) {
  const categories = countByCategory(
    G.properties.filter((p) => player.ownedPropertyIds.includes(p.id)),
  );
  const items = player.inventory
    .map((i) => ({
      instanceId: i.instanceId,
      definition: sampleItems.find((d) => d.id === i.itemId),
    }))
    .filter((i) => i.definition !== undefined);
  const emptySlots = Math.max(0, MAX_INVENTORY_SIZE - items.length);
  return (
    <div className="player-card-collection">
      <ul className="collection-properties" aria-label="保有物件の業種">
        {categories.length === 0 ? (
          <li className="collection-empty">物件なし</li>
        ) : (
          categories.map(({ category, count }) => {
            const style = categoryStyle(category);
            return (
              <li
                key={category}
                className="collection-chip"
                style={{ '--chip-color': style.color } as CSSProperties}
                title={`${style.label} ${count}件`}
                aria-label={`${style.label} ${count}件`}
              >
                <CategoryIcon category={category} size={13} />
                {count}
              </li>
            );
          })
        )}
      </ul>
      <ul
        className="collection-items"
        aria-label={`所持アイテム ${items.length}/${MAX_INVENTORY_SIZE}`}
      >
        {items.map(({ instanceId, definition }) => (
          <li
            key={instanceId}
            className="collection-item"
            style={{ background: itemArt(definition!).color }}
            title={definition!.name}
          >
            <ItemIcon definition={definition!} size={15} label={definition!.name} />
          </li>
        ))}
        {Array.from({ length: emptySlots }, (_, i) => (
          <li key={`empty-${i}`} className="collection-slot" aria-hidden="true" />
        ))}
      </ul>
    </div>
  );
}

/** 全プレイヤーの要約(駒・順位・現在地・現金・総資産・集めた物件とアイテム)。常に画面下部に出す */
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
              <PlayerPieceIcon
                playerId={player.id}
                retired={bankrupt}
                size={26}
                className="player-card-piece"
              />
              <span className="player-card-name" title={pieceStyle(player.id).modelLabel}>
                {player.name}
              </span>
              {bankrupt ? (
                <span className="bankrupt-badge">破産</span>
              ) : (
                <span className="rank-badge">{ranks.get(player.id)}位</span>
              )}
            </div>
            <div className="player-card-location">
              <Icon name="pin" size={13} />
              <span className="player-card-station">
                {bankrupt ? '脱落(駒は盤面から外れた)' : (station?.name ?? '?')}
              </span>
              {active && <span className="turn-pill">手番</span>}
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
            <Collection G={G} player={player} />
          </li>
        );
      })}
    </ul>
  );
}
