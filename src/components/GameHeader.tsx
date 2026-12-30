import type { GameLogEntry } from '../game/types';
import { BrandMark } from './Brand';
import { LOG_ICONS, formatMoney } from './constants';
import { Icon } from './Icon';
import type { MotionLevel } from './turn/motion';
import { MotionSetting } from './turn/MotionSetting';

interface GameHeaderProps {
  scenarioName: string;
  gameLengthYears: number;
  year: number;
  month: number;
  remainingMonths: number;
  turnNumber: number;
  gameOver: boolean;
  destinationName: string;
  destinationReward: number | null;
  /** 次の目的地が決まったのを結果の帯で見せている間は true(目的地の札を光らせる) */
  destinationJustChanged?: boolean;
  latestLog?: GameLogEntry;
  onFocusDestination: () => void;
  onOpenLog: () => void;
  /** 開発用パネルの開閉(?debug=1 で開いたときだけ渡す) */
  onToggleDebug?: () => void;
  debugOpen?: boolean;
  /** サイコロ・移動・手番の切り替えの演出の量 */
  motionLevel: MotionLevel;
  onMotionChange: (level: MotionLevel) => void;
  soundControl?: React.ReactNode;
  onExit: () => void;
}

/** 画面上部: シナリオ名・年月・目的地・最新のできごと。常に見える情報だけを置く */
export function GameHeader({
  scenarioName,
  gameLengthYears,
  year,
  month,
  remainingMonths,
  turnNumber,
  gameOver,
  destinationName,
  destinationReward,
  destinationJustChanged = false,
  latestLog,
  onFocusDestination,
  onOpenLog,
  onToggleDebug,
  debugOpen,
  motionLevel,
  onMotionChange,
  soundControl,
  onExit,
}: GameHeaderProps) {
  return (
    <header className="game-header">
      <div className="game-header-title">
        <BrandMark size={32} />
        <div>
          <h1>{scenarioName}</h1>
          <span className="game-header-sub">
            全{gameLengthYears}年・{gameLengthYears}年目3月末の決算で終了
          </span>
        </div>
      </div>

      <div className="calendar-chip" aria-label="年月">
        <Icon name="calendar" />
        <span className="calendar-date">
          <strong>{year}</strong>年目 <strong>{month}</strong>月
        </span>
        <span className="calendar-rest">
          {gameOver ? '終了' : `残り${remainingMonths}ヶ月`}・ターン{turnNumber}
        </span>
      </div>

      <button
        type="button"
        className={`destination-chip${destinationJustChanged ? ' destination-chip--new' : ''}`}
        onClick={onFocusDestination}
        title="地図で目的地を表示。抽選時に最も近い駒からの最短歩数で先着報酬が決まります"
      >
        <Icon name="flag" />
        <span className="destination-chip-label">
          {destinationJustChanged ? '次の目的地' : '目的地'}
        </span>
        <strong key={destinationName}>{destinationName}</strong>
        {destinationReward !== null && (
          <span className="destination-reward">先着 +{formatMoney(destinationReward)}</span>
        )}
      </button>

      <button type="button" className="news-ticker" onClick={onOpenLog} title="ログを開く">
        {latestLog && (
          <>
            <span className={`news-ticker-icon log-tone--${latestLog.type}`}>
              <Icon name={LOG_ICONS[latestLog.type]} size={16} />
            </span>
            <span className="news-ticker-text">{latestLog.message}</span>
          </>
        )}
      </button>

      <div className="game-header-actions">
        {soundControl}
        <MotionSetting level={motionLevel} onChange={onMotionChange} />
        {onToggleDebug && (
          <button
            type="button"
            className="button-dev"
            onClick={onToggleDebug}
            aria-pressed={debugOpen}
          >
            <Icon name="wrench" size={16} />
            開発用
          </button>
        )}
        <button type="button" className="button-ghost" onClick={onExit}>
          <Icon name="exit" size={16} />
          セットアップに戻る
        </button>
      </div>
    </header>
  );
}
