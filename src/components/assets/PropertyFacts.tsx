import type { PropertyAppraisal } from '../../game/rules/holdings';
import type { EconomicEvent, PlayerId } from '../../game/types';
import { formatMoney, playerColor } from '../constants';
import { ForecastTag } from '../EconomicNews';
import { Icon } from '../Icon';
import { describeModifiers, formatYield, priceTrend } from './assets';
import { SynergyChip } from './SynergyFacts';

/**
 * 物件の金額の小さな部品(物件カード・保有物件・駅情報・トレードで共通)。
 * 価格(価格改定で動く)と、評価額・収益(経済イベントの倍率で動く)を別の札で示し、基準値と混同させない。
 */

/** 価格改定による基準価格からの変動(▲5% / ▼8%)。変動がなければ何も出さない */
export function PriceTrendTag({
  appraisal,
  withLabel = false,
}: {
  appraisal: PropertyAppraisal;
  /** 「価格 ▲5%」のように何の変動かを添える(価格を並べない場所) */
  withLabel?: boolean;
}) {
  const trend = priceTrend(appraisal);
  if (!trend) return null;
  return (
    <span
      className={`price-trend price-trend--${trend.trend} ${withLabel ? 'price-trend--tag' : ''}`}
      title={trend.title}
      aria-label={trend.title}
    >
      {withLabel && '価格 '}
      {trend.text}
    </span>
  );
}

/** 物件に効いている経済イベント(イベント名・効果・期限)。なければ何も出さない */
export function ModifierTags({
  appraisal,
  economicEvents,
  compact = false,
}: {
  appraisal: Pick<PropertyAppraisal, 'modifiers' | 'news'>;
  economicEvents: EconomicEvent[];
  /** イベント名を省く(狭い場所) */
  compact?: boolean;
}) {
  const notes = describeModifiers(appraisal.modifiers, economicEvents);
  if (notes.length === 0 && !appraisal.news) return null;
  return (
    <ul className={`modifier-tags ${compact ? 'modifier-tags--compact' : ''}`}>
      {appraisal.news && (
        <li>
          <ForecastTag news={appraisal.news} />
        </li>
      )}
      {notes.map((note) => (
        <li
          key={note.key}
          className="modifier-tag"
          title={`経済イベント「${note.eventName}」: ${note.effects.map((e) => e.text).join('・')}(${note.until})`}
        >
          <Icon name="news" size={12} />
          {!compact && <span className="modifier-tag-name">{note.eventName}</span>}
          {note.effects.map((effect) => (
            <span key={effect.text} className={`modifier-effect is-${effect.trend}`}>
              {effect.text}
            </span>
          ))}
          <span className="modifier-tag-until">{note.until}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * 物件の金額の表。価格・年換算収益(今の収益率)と、経済イベントで価格と異なるときだけ評価額を並べる。
 * 収益が経済イベントで動いているときは、イベントがない場合の額を添える。
 */
export function PropertyFigures({ appraisal }: { appraisal: PropertyAppraisal }) {
  const valueMoved = appraisal.value !== appraisal.price;
  const incomeMoved = appraisal.income !== appraisal.baseIncome;
  return (
    <dl className="property-figures">
      <div>
        <dt>価格</dt>
        <dd>
          {formatMoney(appraisal.price)} <PriceTrendTag appraisal={appraisal} />
        </dd>
      </div>
      <div>
        <dt>年換算収益</dt>
        <dd>
          {formatMoney(appraisal.income)} <SynergyChip bonus={appraisal.synergyBonus} />
          <span className="figure-note">
            {incomeMoved ? (
              <span title="経済イベントと相乗効果がない場合の年換算収益(価格 × 基準収益率)">
                平常時 {formatMoney(appraisal.baseIncome)}
              </span>
            ) : (
              <>収益率 {formatYield(appraisal.effectiveYieldRate)}</>
            )}
          </span>
        </dd>
      </div>
      <div>
        <dt>3月末までの見込み</dt>
        <dd>
          {formatMoney(appraisal.forecast)}
          <span className="figure-note">今月末から保有</span>
        </dd>
      </div>
      {valueMoved && (
        <div>
          <dt>評価額</dt>
          <dd className={appraisal.value > appraisal.price ? 'is-up' : 'is-down'}>
            {formatMoney(appraisal.value)}
            <span className="figure-note" title="総資産には評価額が入ります">
              総資産に計上
            </span>
          </dd>
        </div>
      )}
    </dl>
  );
}

/** 所有者の色の玉(盤面の所有状況の玉と同じ。未所有は白抜き) */
export function OwnerPip({ ownerId }: { ownerId: PlayerId | null }) {
  return (
    <span
      className={`owner-pip ${ownerId ? 'owner-pip--owned' : ''}`}
      style={ownerId ? { background: playerColor(ownerId) } : undefined}
      aria-hidden="true"
    />
  );
}

/** 金額の言葉の説明(パネルの末尾に折りたたんで置く) */
export function MoneyGlossary() {
  return (
    <details className="money-glossary">
      <summary>
        <Icon name="info" size={14} />
        金額の見方
      </summary>
      <dl>
        <div>
          <dt>価格</dt>
          <dd>
            買うときに払う額。翌年の価格は成長率に振れ幅内の乱数を足した割合で変わります。▲▼は開始時からの差です。
          </dd>
        </div>
        <div>
          <dt>評価額</dt>
          <dd>総資産に入る額。ふだんは価格と同じで、経済イベントの間だけ倍率がかかります。</dd>
        </div>
        <div>
          <dt>年換算収益</dt>
          <dd>
            価格×年収益率。経済イベントの倍率と、持ち主の相乗効果(相乗
            +○%)が掛かります。その月の収益は、月末に持っている人の総資産に年換算額の1/12ずつ加わります。
            3月末までの見込みは、発生中の効果を期限まで反映し、予兆は除いています。
          </dd>
        </div>
        <div>
          <dt>未入金収益</dt>
          <dd>3月末に現金になります。取引後も過去の分は元の持ち主に残り、破産すると失います。</dd>
        </div>
      </dl>
    </details>
  );
}
