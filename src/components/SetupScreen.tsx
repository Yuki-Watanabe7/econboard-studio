import { START_MONTH } from '../game/initialState';
import { getScenario } from '../game/scenarios';
import {
  applyQuickPlayPreset,
  countGameMonths,
  GAME_LENGTH_CHOICES,
  isQuickPlaySetup,
  PLAYER_COUNT_CHOICES,
  QUICK_PLAY_PRESET,
  type GameSetup,
} from '../game/setup';
import { BrandLockup } from './Brand';
import { PlayerPieceIcon } from './art/PlayerPiece';
import { Icon } from './Icon';
import { MapThumbnail } from './MapThumbnail';
import { getScenarioAppearance } from './scenery';
import { Skyline } from './scenery/common';

interface SetupScreenProps {
  scenarios: { id: string; name: string }[];
  setup: GameSetup;
  /** 入力中のシード。空欄なら開始時に自動で決める */
  seed: string;
  onChange: (setup: GameSetup) => void;
  onSeedChange: (seed: string) => void;
  onStart: () => void;
}

/** ゲーム開始前の設定画面(タイトル画面を兼ねる)。シナリオ・人数・年数を選び、新しいゲームを始める */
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
  const appearance = getScenarioAppearance(setup.scenarioId);

  return (
    <div className="title-screen">
      <header className="title-hero">
        <Skyline seed={`title-${setup.scenarioId}`} features={appearance.skyline} />
        <div className="title-hero-content">
          <BrandLockup subtitle="経済ボードゲーム" />
          <h1 className="title-catch">街を巡り、投資して、総資産を競う。</h1>
        </div>
      </header>

      <form
        className="setup-card"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <fieldset className="setup-field">
          <legend>
            <Icon name="map" />
            シナリオ
          </legend>
          <div className="scenario-cards">
            {scenarios.map(({ id, name }) => {
              const scenario = getScenario(id);
              const propertyStations = scenario.map.stations.filter(
                (s) => s.propertyIds.length > 0,
              ).length;
              return (
                <label key={id} className="scenario-card">
                  <input
                    type="radio"
                    name="scenario"
                    value={id}
                    checked={setup.scenarioId === id}
                    onChange={() => onChange({ ...setup, scenarioId: id })}
                  />
                  <MapThumbnail scenario={scenario} />
                  <span className="scenario-card-body">
                    <span className="scenario-card-name">{name}</span>
                    <span className="scenario-card-tagline">
                      {getScenarioAppearance(id).tagline}
                    </span>
                    <span className="scenario-card-stats">
                      {scenario.map.stations.length}マス・物件 {scenario.properties.length}件(
                      {propertyStations}駅)
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="setup-row">
          <fieldset className="setup-field">
            <legend>
              <Icon name="users" />
              プレイ人数
            </legend>
            <div className="segmented">
              {PLAYER_COUNT_CHOICES.map((n) => (
                <label key={n} className="segment">
                  <input
                    type="radio"
                    name="numPlayers"
                    value={n}
                    checked={setup.numPlayers === n}
                    onChange={() => onChange({ ...setup, numPlayers: n })}
                  />
                  <span className="segment-tokens" aria-hidden="true">
                    {Array.from({ length: n }, (_, i) => (
                      <PlayerPieceIcon key={i} playerId={String(i)} size={17} />
                    ))}
                  </span>
                  {n}人
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="setup-field">
            <legend>
              <Icon name="calendar" />
              ゲーム年数
            </legend>
            <div className="segmented">
              {GAME_LENGTH_CHOICES.map((years) => (
                <label key={years} className="segment">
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
        </div>

        <div className="setup-options">
          <button
            type="button"
            className="button-secondary"
            onClick={() => onChange(applyQuickPlayPreset(setup))}
            disabled={isQuickPlaySetup(setup)}
          >
            <Icon name="clock" size={16} />
            短時間試遊プリセット({QUICK_PLAY_PRESET.numPlayers}人・
            {QUICK_PLAY_PRESET.gameLengthYears}年)
          </button>
          {isQuickPlaySetup(setup) && <span className="muted">短時間試遊の設定です</span>}
          <label className="setup-seed">
            シード(任意)
            <input
              value={seed}
              onChange={(e) => onSeedChange(e.target.value)}
              placeholder="空欄なら自動で決める"
            />
          </label>
        </div>

        <div className="setup-footer">
          <p className="setup-summary">
            {scenarioName}・{setup.numPlayers}人・全{setup.gameLengthYears}年 — 1年目{START_MONTH}
            月に始まり、
            {setup.gameLengthYears}年目12月の年次決算で勝敗が決まる({months}ヶ月、手番は計
            {months * setup.numPlayers}回)
          </p>
          <button type="submit" className="button-primary setup-start">
            <Icon name="play" />
            ゲーム開始
          </button>
        </div>
      </form>
    </div>
  );
}
