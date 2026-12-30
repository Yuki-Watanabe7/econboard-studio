import type { EventSignal, ResultRow } from './results';

export type Expression = 'calm' | 'curious' | 'surprised' | 'worried' | 'happy' | 'sad';

export interface Reaction {
  guide: 'conductor' | 'reporter';
  expression: Expression;
}

const expressions: Record<EventSignal, Expression> = {
  up: 'happy',
  down: 'sad',
  mixed: 'surprised',
  flat: 'calm',
  pending: 'curious',
  miss: 'calm',
  held: 'worried',
};

/** 案内役は全員共通。予兆の効果や購入代金の符号から損得を推測しない。 */
export function reactionFor(row: ResultRow): Reaction | null {
  const { art } = row;
  if (art.type === 'event') {
    const expression = expressions[art.signal];
    if (art.subject === 'cash') return { guide: 'conductor', expression };
    // 相場が一方向に動いても、保有者がいなければ誰の損益にもならない。
    const noOwner = row.holdings.length === 0 && (art.signal === 'up' || art.signal === 'down');
    return { guide: 'reporter', expression: noOwner ? 'calm' : expression };
  }
  if (row.milestone === 'expansion') return { guide: 'reporter', expression: 'happy' };
  switch (row.kind) {
    case 'itemGained':
    case 'destinationReached':
    case 'gameOver':
      return { guide: 'conductor', expression: 'happy' };
    case 'cash': {
      const amount = row.amounts[0]?.amount;
      if (amount === undefined) return null;
      const signal = amount > 0 ? 'up' : amount < 0 ? 'down' : 'flat';
      return { guide: 'conductor', expression: expressions[signal] };
    }
    case 'propertyIncome':
      // 年次決算には物件価格の改定も含む。入金だけで総資産の増減は判断できない。
      return { guide: 'reporter', expression: 'calm' };
    default:
      return null;
  }
}
