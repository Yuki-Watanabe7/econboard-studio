import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupState } from '../../game/__tests__/testUtils';
import { feedTiming, pushPanel } from '../results/feed';
import type { ResultRow } from '../results/results';
import { motionCue, musicScene, resultCue, type SoundFrame } from '../sound/cues';
import { createEffect, type Effect } from '../sound/effects';
import { readSoundSettings, saveSoundSettings, SoundPlayer } from '../sound/player';

function row(logId: number, fields: Partial<ResultRow>): ResultRow {
  return {
    logId,
    kind: 'cash',
    tone: 'info',
    art: { type: 'icon', icon: 'coin' },
    kicker: '',
    title: '',
    notes: [],
    tags: [],
    amounts: [],
    holdings: [],
    ...fields,
  };
}

function panel(...rows: ResultRow[]) {
  return pushPanel(
    [],
    { rows, changes: [], lastLogId: rows.at(-1)!.logId },
    0,
    feedTiming('off'),
  )[0];
}

describe('結果の帯と効果音', () => {
  it('通常の決算や移動では曲を変えず、優勝発表か結果へのスキップで切り替える', () => {
    const shown = setupState();
    const final = { ...shown, gameOver: true };
    const last = panel(row(1, { kind: 'propertyIncome' }), row(2, { kind: 'gameOver' }));
    expect(musicScene({ shown })).toBe('city');
    expect(musicScene({ shown, panel: panel(row(1, { kind: 'propertyIncome' })) })).toBe('city');
    expect(musicScene({ shown: final, panel: { ...last, shown: 1 } })).toBe('city');
    expect(musicScene({ shown: final, panel: last })).toBe('skyline');
    expect(musicScene({ shown: final })).toBe('skyline');
  });

  it('新しく表示した行だけ鳴らし、一括表示・前の帯への切替で重ねない', () => {
    const all = panel(
      row(1, { kind: 'destinationReached' }),
      row(2, { kind: 'destinationChanged' }),
      row(3, { kind: 'itemGained' }),
    );
    const first = { ...all, shown: 1 };
    expect(resultCue(undefined, first)).toBe('reward');
    expect(resultCue(first, { ...first })).toBeNull();
    expect(resultCue(first, all)).toBe('item');
    expect(resultCue(undefined, all)).toBe('reward');
    expect(resultCue(all, undefined)).toBeNull();
    const next = panel(row(4, { kind: 'propertyBought' }));
    expect(resultCue(first, next)).toBe('purchase');
    expect(resultCue(next, all)).toBeNull();
    const bonus = panel(row(5, { kind: 'propertyBought', milestone: 'expansion' }));
    expect(resultCue(next, bonus)).toBe('reward');
    expect(resultCue(bonus, bonus)).toBeNull();
    expect(resultCue(bonus, panel(row(6, { kind: 'propertiesSold' })))).toBe('purchase');
  });

  it('収益を現金に移す決算は中立の通知音。連続した優勝発表と重ねない', () => {
    const settlement = panel(
      row(7, { kind: 'propertyIncome', amounts: [{ playerId: '0', amount: 1200, label: '入金' }] }),
    );
    const final = panel(...settlement.rows, row(8, { kind: 'gameOver' }));
    expect(resultCue(undefined, settlement)).toBe('news');
    expect(resultCue(settlement, final)).toBe('victory');
    expect(resultCue(final, undefined)).toBeNull();
  });

  it('優勝の発表で1回だけ鳴らし、決算・破産と一括表示しても優勝を優先する', () => {
    const final = panel(row(8, { kind: 'bankrupt' }), row(9, { kind: 'gameOver' }));
    const pending = { ...final, shown: 1 };
    expect(resultCue(undefined, pending)).toBe('warning');
    expect(resultCue(pending, final)).toBe('victory');
    expect(resultCue(undefined, final)).toBe('victory');
    expect(resultCue(final, undefined)).toBeNull();
    expect(resultCue(pending, undefined)).toBe('victory');
    expect(resultCue(undefined, undefined)).toBeNull();
  });

  it('案内役と同じ情報で、損益・保留・保有者のいない相場変化を区別する', () => {
    const cash = (amount: number) => row(1, { amounts: [{ playerId: '0', amount, label: '' }] });
    expect(resultCue(undefined, panel(cash(100)))).toBe('gain');
    expect(resultCue(undefined, panel(cash(-100)))).toBe('loss');
    const down = row(2, {
      kind: 'economicEvent',
      art: { type: 'event', subject: 'market', signal: 'down' },
    });
    expect(resultCue(undefined, panel(down))).toBe('news');
    expect(
      resultCue(
        undefined,
        panel({ ...down, holdings: [{ playerId: '0', propertyCount: 1, netWorthChange: -20 }] }),
      ),
    ).toBe('loss');
    expect(
      resultCue(
        undefined,
        panel(row(3, { art: { type: 'event', subject: 'cash', signal: 'held' } })),
      ),
    ).toBe('warning');
  });

  it('ショップの代金と入手が1行のときは購入音を1つだけ出す', () => {
    const item = row(4, { kind: 'itemGained' });
    expect(resultCue(undefined, panel(item))).toBe('item');
    expect(
      resultCue(
        undefined,
        panel({ ...item, amounts: [{ playerId: '0', amount: -100, label: '購入' }] }),
      ),
    ).toBe('purchase');
  });
});

describe('演出に同期する効果音', () => {
  const initial: SoundFrame = {
    shown: setupState(),
    rolling: false,
    selected: null,
    travel: null,
    step: 0,
  };
  const chosen: SoundFrame = {
    ...initial,
    shown: {
      ...initial.shown,
      turnStage: 'awaitingDestination',
      diceRollCount: 1,
      lastDiceRoll: 6,
      reachableStationIds: ['central'],
    },
  };
  const moving = { ...chosen, travel: { key: '1:1', steps: 6, timing: { stepMs: 420 } } };
  const arrived: SoundFrame = { ...chosen, shown: { ...chosen.shown, turnStage: 'arrived' } };

  it('サイコロを省略したときは確定音のみ、スキップ後の再描画は無音', () => {
    const rolling = { ...chosen, rolling: true };
    expect(motionCue(initial, rolling)).toBe('roll');
    expect(motionCue(initial, chosen)).toBe('land');
    expect(motionCue(rolling, chosen)).toBe('land');
    expect(motionCue(chosen, chosen)).toBeNull();
  });

  it('途中の駅の反復を抑え、到着・スキップ・演出なしで停止音は1回だけ', () => {
    expect(motionCue(chosen, moving)).toBe('depart');
    const steps = Array.from({ length: 7 }, (_, step) => ({ ...moving, step }));
    expect(steps.slice(1).map((next, i) => motionCue(steps[i], next))).toEqual([
      null,
      'rail',
      null,
      'rail',
      null,
      'arrive',
    ]);
    expect(motionCue(steps[6], arrived)).toBeNull();
    expect(motionCue(steps[1], arrived)).toBe('arrive');
    expect(motionCue(chosen, arrived)).toBe('arrive');
    expect(motionCue(moving, initial)).toBe('stop');
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('ブラウザの音声再生', () => {
  it('到着と優勝に異なる長さの余韻を持たせ、どの音も無音・振幅超過がない', () => {
    const effects: Effect[] = [
      'select',
      'roll',
      'land',
      'depart',
      'rail',
      'arrive',
      'purchase',
      'item',
      'reward',
      'victory',
      'gain',
      'loss',
      'warning',
      'news',
    ];
    const context = {
      createBuffer(_channels: number, length: number, rate: number) {
        const samples = new Float32Array(length);
        return {
          duration: length / rate,
          copyToChannel: (data: Float32Array) => samples.set(data),
          getChannelData: () => samples,
        };
      },
    };
    for (const effect of effects) {
      const buffer = createEffect(context as unknown as AudioContext, effect);
      const peak = buffer
        .getChannelData(0)
        .reduce((max, value) => Math.max(max, Math.abs(value)), 0);
      expect(buffer.duration).toBeLessThanOrEqual(effect === 'victory' ? 2 : 1);
      if (effect === 'reward') expect(buffer.duration).toBeGreaterThan(0.85);
      if (effect === 'victory') expect(buffer.duration).toBeGreaterThan(1.7);
      expect(peak).toBeGreaterThan(0.01);
      expect(peak).toBeLessThan(1);
    }
  });

  it('保存値を検査し、保存が禁止されても操作を続けられる', () => {
    const base = readSoundSettings();
    const localStorage = {
      getItem: vi.fn(() => '{"effects":200,"music":13,"effectsMuted":true}'),
      setItem: vi.fn(),
    };
    vi.stubGlobal('window', { localStorage });
    const saved = readSoundSettings();
    expect(saved).toEqual({ ...base, effectsMuted: true, music: 13 });
    saveSoundSettings(saved);
    expect(localStorage.setItem).toHaveBeenCalledWith(expect.any(String), JSON.stringify(saved));
    localStorage.getItem.mockReturnValue('broken');
    expect(readSoundSettings()).toEqual(base);
    localStorage.setItem.mockImplementation(() => {
      throw new Error('disabled');
    });
    expect(() => saveSoundSettings(base)).not.toThrow();
  });

  it('再生不可でも操作でき、開始待ちの音を後から流さない', () => {
    vi.stubGlobal('document', { hidden: false });
    const player = new SoundPlayer(readSoundSettings());
    expect(() => player.unlock()).not.toThrow();
    const resume = vi.fn().mockRejectedValue(new Error('blocked'));
    const render = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        resume = resume;
        createGain() {
          return { gain: { value: 1 }, connect: vi.fn() };
        }
        createBuffer = render;
      },
    );
    player.unlock();
    player.play('roll', 'motion');
    expect(resume).toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  function mockAudio() {
    const sources: {
      stop: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      loop: boolean;
    }[] = [];
    const close = vi.fn().mockResolvedValue(undefined);
    const volumes: { value: number }[] = [];
    const ramp = vi.fn();
    const decode = vi.fn().mockResolvedValue({ duration: 80 });
    const clock = { time: 0 };
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(new ArrayBuffer(1)));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        get currentTime() {
          return clock.time;
        }
        decodeAudioData = decode;
        close = close;
        createGain() {
          const gain = {
            value: 1,
            cancelScheduledValues: vi.fn(),
            setValueAtTime(value: number) {
              this.value = value;
            },
            linearRampToValueAtTime(value: number, end: number) {
              ramp(value, end);
              this.value = value;
            },
            setTargetAtTime(value: number) {
              this.value = value;
            },
          };
          volumes.push(gain);
          return { context: this, gain, connect: vi.fn() };
        }
        createBuffer() {
          return { copyToChannel: vi.fn() };
        }
        createBufferSource() {
          const source = {
            loop: false,
            start: vi.fn(),
            stop: vi.fn(),
            connect: vi.fn(),
            disconnect: vi.fn(),
          };
          sources.push(source);
          return source;
        }
      },
    );
    return { sources, close, volumes, fetch, decode, clock, ramp };
  }

  it('音量0やタブ非表示で停止し、復帰時はループ中の位置から1回だけ再開する', async () => {
    const { sources, fetch, clock, ramp } = mockAudio();
    const settings = readSoundSettings();
    const player = new SoundPlayer({ ...settings, music: 0 });
    player.unlock();
    expect(fetch).not.toHaveBeenCalled();
    player.configure(settings);
    await vi.waitFor(() => expect(sources).toHaveLength(1));
    clock.time = 83;
    player.configure({ ...settings, music: 0 });
    expect(sources[0].stop).toHaveBeenCalledOnce();
    clock.time = 90;
    player.configure(settings);
    expect(sources[1].start).toHaveBeenCalledWith(90, 3);
    vi.stubGlobal('document', { hidden: true });
    player.stopAll();
    player.resumeMusic();
    expect(sources[1].stop).toHaveBeenCalledOnce();
    expect(sources).toHaveLength(2);
    vi.stubGlobal('document', { hidden: false });
    player.resumeMusic();
    player.unlock();
    player.setMusic('city');
    expect(sources).toHaveLength(3);
    expect(fetch).toHaveBeenCalledOnce();
    player.setMusic('skyline');
    expect(sources[2].stop).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(sources).toHaveLength(4));
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/music/city.mp3', '/music/skyline.mp3']);
    expect(sources[3].start).toHaveBeenCalledWith(90, 0);
    // 結果曲の最初の和音が鳴る間に設定音量まで上がる。
    expect(ramp).toHaveBeenLastCalledWith(settings.music / 100, clock.time + 0.08);
    player.dispose();
    expect(sources[3].stop).toHaveBeenCalledOnce();
  });

  it.each(['場面変更', 'ミュート', '盤面終了'])(
    'デコード中の%sで古い曲を再生しない',
    async (reason) => {
      const { sources, fetch, decode } = mockAudio();
      let finish!: (value: AudioBuffer) => void;
      decode.mockReturnValueOnce(
        new Promise<AudioBuffer>((resolve) => {
          finish = resolve;
        }),
      );
      const settings = readSoundSettings();
      const player = new SoundPlayer(settings);
      player.unlock();
      await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce());
      if (reason === '場面変更') player.setMusic('skyline');
      if (reason === 'ミュート') player.configure({ ...settings, musicMuted: true });
      if (reason === '盤面終了') player.dispose();
      expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
      finish({ duration: 80 } as AudioBuffer);
      await vi.waitFor(() => expect(sources).toHaveLength(reason === '場面変更' ? 1 : 0));
      player.dispose();
    },
  );

  it('曲の取得に失敗しても効果音を使え、連打で再取得しない', async () => {
    const { sources, fetch } = mockAudio();
    fetch.mockRejectedValueOnce(new Error('offline'));
    const player = new SoundPlayer(readSoundSettings());
    player.unlock();
    await Promise.resolve();
    player.unlock();
    player.play('select', 'selection');
    expect(fetch).toHaveBeenCalledOnce();
    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(false);
    player.dispose();
  });

  it('同じ系統は置換し、効果音とBGMを個別に調整して画面を閉じたとき解放する', async () => {
    const { sources, close, volumes, fetch } = mockAudio();
    const settings = readSoundSettings();
    const player = new SoundPlayer(settings);
    player.play('select', 'selection');
    player.setMusic('city');
    expect(fetch).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
    player.unlock();
    player.unlock();
    await vi.waitFor(() => expect(sources).toHaveLength(1));
    expect(fetch).toHaveBeenCalledOnce();
    expect(sources[0].loop).toBe(true);
    player.play('roll', 'motion');
    player.play('land', 'motion');
    player.play('item', 'result');
    player.play('reward', 'result');
    player.play('gain', 'result');
    expect(sources).toHaveLength(6);
    expect(sources[1].stop).toHaveBeenCalledOnce();
    expect(sources[2].stop).not.toHaveBeenCalled();
    expect(sources[3].stop).toHaveBeenCalledOnce();
    expect(sources[4].stop).not.toHaveBeenCalled();
    player.configure({ ...settings, effectsMuted: true, music: 17 });
    expect(volumes.map((g) => g.value)).toEqual([0, 0.17]);
    expect(sources[2].stop).toHaveBeenCalledOnce();
    expect(sources[4].stop).toHaveBeenCalledOnce();
    expect(sources[5].stop).toHaveBeenCalledOnce();
    expect(sources[0].stop).not.toHaveBeenCalled();
    player.play('roll', 'motion');
    expect(sources).toHaveLength(6);
    player.configure({ ...settings, musicMuted: true });
    expect(volumes[0].value).toBe(settings.effects / 100);
    expect(sources[0].stop).toHaveBeenCalledOnce();
    player.play('depart', 'motion');
    player.stopAll();
    expect(sources[6].stop).toHaveBeenCalledOnce();
    expect(sources[0].stop).toHaveBeenCalledOnce();
    vi.stubGlobal('document', { hidden: true });
    player.play('rail', 'motion');
    player.unlock();
    expect(sources).toHaveLength(7);
    player.dispose();
    expect(sources[0].stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });
});
