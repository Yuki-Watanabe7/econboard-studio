import { Die, DieSlot } from './Die';
import { formatDiceResult, type RollTiming } from './motion';

interface DiceTrayProps {
  /** 個々の出目(ゲーム層の GameState.lastDiceRolls)。空ならまだ振っていない */
  rolls: number[];
  steps?: number | null;
  /** 振るたびに変わる値(GameState.diceRollCount)。変わるとサイコロを置き直して転がし直す */
  rollKey: number;
  /** 転がっている最中か(出目はまだ見せない) */
  rolling: boolean;
  timing: RollTiming;
  /** 転がっている最中に押すと、すぐに出目を確定して見せる */
  onSkip?: () => void;
  size?: number;
}

/**
 * サイコロの皿。立体のサイコロと、止まった後の出目(複数なら内訳と合計)を並べる。
 * 転がっている間は合計を伏せ、皿を押すと演出をスキップできる。
 */
export function DiceTray({
  rolls,
  steps,
  rollKey,
  rolling,
  timing,
  onSkip,
  size = 44,
}: DiceTrayProps) {
  const total = rolls.reduce((sum, r) => sum + r, 0);
  const adjusted = steps != null && steps !== total;
  const label =
    rolls.length === 0
      ? 'サイコロ(まだ振っていない)'
      : rolling
        ? 'サイコロを振っています'
        : `サイコロの出目 ${formatDiceResult(rolls)}${adjusted ? `、移動${steps}歩` : ''}`;
  return (
    <div
      className={`dice-tray ${rolling ? 'dice-tray--rolling' : ''}`}
      role="group"
      aria-label={label}
    >
      <span className="dice-tray-dice">
        {rolls.length === 0 ? (
          <DieSlot size={size} />
        ) : (
          rolls.map((value, i) => (
            <Die
              key={`${rollKey}-${i}`}
              value={value}
              index={i}
              size={size}
              rolling={rolling}
              timing={timing}
            />
          ))
        )}
      </span>
      {rolls.length > 0 && (
        <span className="dice-result" aria-hidden="true">
          {rolling ? (
            <span className="dice-result-pending">?</span>
          ) : (
            <span key={rollKey} className="dice-result-settled">
              <span className="dice-result-label">
                {adjusted ? '歩数' : rolls.length > 1 ? '合計' : '出目'}
              </span>
              <span className="dice-total">{steps ?? total}</span>
              {(adjusted || rolls.length > 1) && (
                <span className="dice-breakdown">
                  {rolls.join(' + ')}
                  {adjusted && ' − 1'}
                </span>
              )}
            </span>
          )}
        </span>
      )}
      {rolling && onSkip && (
        <button type="button" className="dice-skip" onClick={onSkip}>
          スキップ
        </button>
      )}
    </div>
  );
}
