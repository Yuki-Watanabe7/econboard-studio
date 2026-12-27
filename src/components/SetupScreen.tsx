import { START_MONTH } from '../game/initialState';
import {
  applyQuickPlayPreset,
  countGameMonths,
  GAME_LENGTH_CHOICES,
  isQuickPlaySetup,
  PLAYER_COUNT_CHOICES,
  QUICK_PLAY_PRESET,
  type GameSetup,
} from '../game/setup';

interface SetupScreenProps {
  scenarios: { id: string; name: string }[];
  setup: GameSetup;
  /** 入力中のシード。空欄なら開始時に自動で決める */
  seed: string;
  onChange: (setup: GameSetup) => void;
  onSeedChange: (seed: string) => void;
  onStart: () => void;
}

/** ゲーム開始前の設定画面。シナリオ・人数・年数を選び、新しいゲームを始める */
export function SetupScreen({
  scenarios,
  setup,
  seed,
  onChange,
  onSeedChange,
  onStart,
}: SetupScreenProps) {
  const scenarioName = scenarios.find((s) => s.id === setup.scenarioId)?.name ?? setup.scenarioId;
  const months = countGameMonths(setup.gameLengthYears);

  return (
    <div className="setup-screen">
      <h1>EconBoard Studio</h1>
      <p className="muted">編集可能な経済ボードゲーム基盤(開発版)</p>
      <form
        className="panel setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <fieldset className="setup-field">
          <legend>シナリオ</legend>
          <div className="choice-group">
            {scenarios.map((scenario) => (
              <label key={scenario.id} className="choice">
                <input
                  type="radio"
                  name="scenario"
                  value={scenario.id}
                  checked={setup.scenarioId === scenario.id}
                  onChange={() => onChange({ ...setup, scenarioId: scenario.id })}
                />
                {scenario.name}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="setup-field">
          <legend>プレイ人数</legend>
          <div className="choice-group">
            {PLAYER_COUNT_CHOICES.map((n) => (
              <label key={n} className="choice">
                <input
                  type="radio"
                  name="numPlayers"
                  value={n}
                  checked={setup.numPlayers === n}
                  onChange={() => onChange({ ...setup, numPlayers: n })}
                />
                {n}人
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="setup-field">
          <legend>ゲーム年数</legend>
          <div className="choice-group">
            {GAME_LENGTH_CHOICES.map((years) => (
              <label key={years} className="choice">
                <input
                  type="radio"
                  name="gameLengthYears"
                  value={years}
                  checked={setup.gameLengthYears === years}
                  onChange={() => onChange({ ...setup, gameLengthYears: years })}
                />
                {years}年({countGameMonths(years)}ヶ月)
              </label>
            ))}
          </div>
        </fieldset>

        <div className="setup-preset">
          <button
            type="button"
            className="button-secondary"
            onClick={() => onChange(applyQuickPlayPreset(setup))}
            disabled={isQuickPlaySetup(setup)}
          >
            短時間試遊プリセット({QUICK_PLAY_PRESET.numPlayers}人・
            {QUICK_PLAY_PRESET.gameLengthYears}年)
          </button>
          {isQuickPlaySetup(setup) && <span className="muted">短時間試遊の設定です</span>}
        </div>

        <label className="setup-seed">
          シード(任意)
          <input
            value={seed}
            onChange={(e) => onSeedChange(e.target.value)}
            placeholder="空欄なら自動で決める"
          />
        </label>

        <p className="setup-summary">
          {scenarioName}・{setup.numPlayers}人・全{setup.gameLengthYears}年 — 1年目{START_MONTH}
          月に始まり、
          {setup.gameLengthYears}年目12月の年次決算で勝敗が決まる({months}ヶ月、手番は計
          {months * setup.numPlayers}回)
        </p>

        <button type="submit" className="setup-start">
          ゲーム開始
        </button>
      </form>
    </div>
  );
}
