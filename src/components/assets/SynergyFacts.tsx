import type { PlayerHoldings, PurchaseSynergyPreview } from '../../game/rules/holdings';
import { INDUSTRY_GROUPS } from '../../game/rules/synergy';
import type { EconomicEvent, GameState } from '../../game/types';
import { Icon } from '../Icon';
import { formatSignedMoney } from '../results/results';
import { categoryStyle } from '../art/categories';
import {
  MAX_SYNERGY_TEXT,
  describeSynergy,
  formatBonus,
  summarizePurchaseSynergy,
  tierText,
  type SynergyLine,
} from './synergy';

/**
 * 商圏・産業の相乗効果の部品(購入カード・資産パネル・移動先の候補で共通)。
 * 条件・成立状況・効果はルール層(rules/synergy.ts・rules/holdings.ts)の値をそのまま言葉にする。
 */

/** 物件に効いている相乗効果の加算(「相乗 +20%」)。0 なら何も出さない */
export function SynergyChip({
  bonus,
  prefix = '相乗',
  title = '商圏・産業の相乗効果による収益の加算',
}: {
  bonus: number;
  prefix?: string;
  title?: string;
}) {
  if (bonus <= 0) return null;
  return (
    <span className="synergy-chip" title={title}>
      <Icon name="layers" size={11} />
      {prefix} {formatBonus(bonus)}
    </span>
  );
}

const STATE_LABEL: Record<SynergyLine['state'], string> = {
  active: '成立',
  pending: '未成立',
  blocked: '不成立',
  suspended: '停止中',
};

/** 相乗効果1件の行(種類・名前・数・状態) */
function SynergyRow({
  line,
  showCompetition = true,
}: {
  line: SynergyLine;
  showCompetition?: boolean;
}) {
  return (
    <li className={`synergy-row synergy-row--${line.state}`}>
      <span className={`synergy-kind synergy-kind--${line.kind}`}>{line.kindLabel}</span>
      <span className="synergy-name" title={line.members}>
        {line.name}
        <span className="figure-note">{line.countText}</span>
      </span>
      <span className="synergy-status" aria-label={`${STATE_LABEL[line.state]} ${line.statusText}`}>
        {line.statusText}
        {line.nextText && <span className="figure-note">{line.nextText}</span>}
      </span>
      {showCompetition && line.competition && (
        <span className="synergy-competition">{line.competition}</span>
      )}
    </li>
  );
}

/**
 * 購入カードの相乗効果: 買った場合のこの物件の商圏・産業の状態、段階の変化、他のプレイヤーへの影響、
 * 年換算収益の増加(保有物件への波及を含む)を並べる。
 */
export function PurchaseSynergy({
  G,
  preview,
  economicEvents,
}: {
  G: GameState;
  preview: PurchaseSynergyPreview;
  economicEvents: EconomicEvent[];
}) {
  const summary = summarizePurchaseSynergy(G, preview, economicEvents);
  return (
    <div className="purchase-synergy">
      <div className="purchase-synergy-head">
        <span className="figure-label">
          <Icon name="layers" size={12} /> 相乗効果(購入した場合)
        </span>
        {summary.bonusText ? (
          <span className="synergy-chip">この物件 {summary.bonusText}</span>
        ) : (
          <span className="muted">この物件への加算なし</span>
        )}
      </div>
      <ul className="synergy-rows">
        {summary.lines.map((line) => (
          <SynergyRow key={line.key} line={line} />
        ))}
      </ul>
      {(summary.changes.length > 0 || summary.rivals.length > 0) && (
        <ul className="synergy-changes">
          {[...summary.changes, ...summary.rivals].map((c) => (
            <li key={c.text} className={`is-${c.trend}`}>
              {c.text}
            </li>
          ))}
        </ul>
      )}
      <p className="purchase-synergy-gain">
        保有物件の年換算収益 {formatSignedMoney(preview.incomeGain)}
        {preview.synergyGain !== 0 && (
          <span className="figure-note">うち相乗効果 {formatSignedMoney(preview.synergyGain)}</span>
        )}
      </p>
    </div>
  );
}

/**
 * 資産パネルの相乗効果: 成立・不成立・停止中のものを並べ、あと1つで成立するものはまとめて示す。
 */
export function HoldingsSynergy({
  G,
  holdings,
  economicEvents,
}: {
  G: GameState;
  holdings: PlayerHoldings;
  economicEvents: EconomicEvent[];
}) {
  const lines = [...holdings.synergies.areas, ...holdings.synergies.industries].map((s) =>
    describeSynergy(G, s, economicEvents),
  );
  const shown = lines.filter((l) => l.state !== 'pending');
  const pending = lines.filter((l) => l.state === 'pending');
  if (lines.length === 0) return null;
  return (
    <div className="holdings-synergy">
      <h4 className="holdings-synergy-head">
        <Icon name="layers" size={14} />
        相乗効果
        <span className="sheet-count">年換算収益 {formatSignedMoney(holdings.synergyIncome)}</span>
      </h4>
      {shown.length > 0 ? (
        <ul className="synergy-rows">
          {shown.map((line) => (
            <SynergyRow key={line.key} line={line} />
          ))}
        </ul>
      ) : (
        <p className="muted">成立している相乗効果はありません。</p>
      )}
      {pending.length > 0 && (
        <p className="synergy-pending">
          <span className="figure-label">あと少しで成立</span>
          {pending
            .map((l) => `${l.kindLabel}「${l.name}」${l.countText}(${l.statusText})`)
            .join('、')}
        </p>
      )}
    </div>
  );
}

/** 相乗効果のしくみ(パネルの末尾に折りたたんで置く) */
export function SynergyGlossary() {
  return (
    <details className="money-glossary">
      <summary>
        <Icon name="layers" size={14} />
        相乗効果のしくみ
      </summary>
      <dl>
        <div>
          <dt>商圏</dt>
          <dd>
            同じ地域で、自分の物件がある駅の数({tierText('area')}
            )。その地域の自分の物件すべての収益に加わります。駅群は1駅と数えます。その地域で自分より多くの駅に物件を持つ人がいると不成立です(同数なら両方に成立)。
          </dd>
        </div>
        <div>
          <dt>産業</dt>
          <dd>
            関連する業種のまとまりで、自分が持つ業種の数({tierText('industry')}
            )。同じ業種を何件持っても1業種です。
            <ul className="synergy-groups">
              {INDUSTRY_GROUPS.map((g) => (
                <li key={g.id}>
                  {g.name}: {g.categories.map((c) => categoryStyle(c).label).join('・')}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>停止と上限</dt>
          <dd>
            対象の地域、またはまとまりの業種に、収益か評価額を下げる経済イベントが出ている間は止まります。1件に効くのは合計
            {MAX_SYNERGY_TEXT}まで。評価額(総資産)には効かず、毎月末の収益に効きます。
          </dd>
        </div>
        <div>
          <dt>集中と分散</dt>
          <dd>
            同じ地域・まとまりに集めると加算が大きい一方、そこで不況が起きると収益と加算を同時に失います。分散すると加算は小さく、不況の影響も小さくなります。
          </dd>
        </div>
      </dl>
    </details>
  );
}
