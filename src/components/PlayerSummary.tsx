import { useMemo, type CSSProperties } from 'react';
import { MAX_INVENTORY_SIZE } from '../game/rules/items';
import { buildFinalRanking } from '../game/rules/settlement';
import { sampleItems } from '../game/sampleData';
import { distancesToDestination } from '../game/rules/movement';
import type { GameState, Player, StationId } from '../game/types';
import { CategoryIcon } from './art/CategoryArt';
import { categoryStyle, countByCategory } from './art/categories';
import { ItemIcon } from './art/ItemArt';
import { itemArt } from './art/items';
import { pieceStyle } from './art/pieces';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { formatMoney, playerColor } from './constants';
import { Icon } from './Icon';
import type { BalanceChange } from './results/results';
import { BalanceDelta } from './results/ResultFeed';

interface PlayerSummaryProps {
  G: GameState;
  currentPlayerId: string;
  destinationId?: StationId;
  /** 直前の操作での現金・総資産の変化(結果の帯を見せている間だけ渡す) */
  changes?: BalanceChange[];
  /** 変化の見分け(新しい操作の結果のたびに変わり、変化の札を出し直す) */
  changeKey?: string;
  /** プレイヤーを押したとき、その人の保有資産を開く */
  onOpenHoldings?: (playerId: string) => void;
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

/**
 * 全プレイヤーの要約(駒・順位・現在地・総資産・現金・物件数・集めた物件とアイテム)。常に画面下部に出す。
 * 順位の基準の総資産を先に置く。押すと「資産」パネルでその人の保有物件を開く。
 */
export function PlayerSummary({
  G,
  currentPlayerId,
  destinationId = G.currentDestinationStationId,
  changes = [],
  changeKey,
  onOpenHoldings,
}: PlayerSummaryProps) {
  // 順位は最終順位と同じ規則(同額同順位・破産者は下位)で、現在の総資産から並べる
  const distances = useMemo(
    () => distancesToDestination(G.map, destinationId),
    [G.map, destinationId],
  );
  const ranks = new Map(buildFinalRanking(G).map((e) => [e.playerId, e.rank]));
  return (
    <ul className="player-cards" aria-label="プレイヤー">
      {G.players.map((player) => {
        const station = G.map.stations.find((s) => s.id === player.currentStationId);
        const steps = distances.get(player.currentStationId);
        const bankrupt = player.status.bankrupt;
        const active = !G.gameOver && player.id === currentPlayerId;
        const change = changes.find((c) => c.playerId === player.id);
        return (
          <li
            key={player.id}
            className={`player-card ${active ? 'player-card--active' : ''} ${bankrupt ? 'player-card--bankrupt' : ''} ${change ? 'player-card--changed' : ''}`}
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
              {onOpenHoldings ? (
                // カード全体を押せるようにする(::after で広げる。カードの中に入れ子のボタンは置かない)
                <button
                  type="button"
                  className="player-card-name player-card-open"
                  onClick={() => onOpenHoldings(player.id)}
                  title={`${player.name}(${pieceStyle(player.id).modelLabel})の資産を見る`}
                >
                  {player.name}
                </button>
              ) : (
                <span className="player-card-name" title={pieceStyle(player.id).modelLabel}>
                  {player.name}
                </span>
              )}
              {bankrupt ? (
                <span className="bankrupt-badge">破産</span>
              ) : change ? (
                // 直前の操作で現金・総資産が動いた間は、順位の札の位置にその増減を出す(名前を詰めないため)
                <BalanceDelta key={changeKey} change={change} />
              ) : (
                <span
                  className={`rank-badge ${ranks.get(player.id) === 1 ? 'rank-badge--top' : ''}`}
                >
                  {ranks.get(player.id)}位
                </span>
              )}
            </div>
            <div className="player-card-location">
              <Icon name="pin" size={13} />
              <span className="player-card-station">
                {bankrupt ? '脱落(駒は盤面から外れた)' : (station?.name ?? '?')}
              </span>
              {!bankrupt && !G.gameOver && (
                <span className="player-distance" title="目的地までの最短歩数">
                  <Icon name="flag" size={12} />
                  {steps === undefined ? '経路なし' : `最短${steps}歩`}
                </span>
              )}
              {active && <span className="turn-pill">手番</span>}
            </div>
            <dl className="player-card-stats">
              <div>
                <dt>総資産</dt>
                <dd className="net-worth">{formatMoney(player.netWorth)}</dd>
              </div>
              <div>
                <dt>現金</dt>
                <dd>{formatMoney(player.cash)}</dd>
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
