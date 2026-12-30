import { createEffect, type Effect } from './effects';
import type { MusicScene } from './cues';
import { BoardMusic } from './music';

export interface SoundSettings {
  effects: number;
  effectsMuted: boolean;
  music: number;
  musicMuted: boolean;
}

const STORAGE_KEY = 'econboard:sound';
const defaults: SoundSettings = { effects: 55, effectsMuted: false, music: 35, musicMuted: false };

export function readSoundSettings(): SoundSettings {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
    const volume = (value: unknown, fallback: number) =>
      typeof value === 'number' && value >= 0 && value <= 100 ? Math.round(value) : fallback;
    return {
      effects: volume(saved.effects, defaults.effects),
      effectsMuted: saved.effectsMuted === true,
      music: volume(saved.music, defaults.music),
      musicMuted: saved.musicMuted === true,
    };
  } catch {
    return defaults;
  }
}

export function saveSoundSettings(settings: SoundSettings) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 保存を禁止しているブラウザでも、今の盤面では音量を変えられる。
  }
}

type Channel = 'motion' | 'selection' | 'result' | 'celebration';

/** 盤面1つの再生器。操作前・再開待ちの効果音は予約せず、画面とずれた再生を防ぐ。 */
export class SoundPlayer {
  private context?: AudioContext;
  private effects?: GainNode;
  private music?: BoardMusic;
  private scene: MusicScene = 'city';
  private readonly sources = new Map<Channel, AudioBufferSourceNode>();
  private readonly buffers = new Map<Effect, AudioBuffer>();

  constructor(private settings: SoundSettings) {}

  /** ブラウザが再生を許可するユーザー操作の中からだけ呼ぶ。 */
  unlock() {
    if (document.hidden) return;
    try {
      if (!this.context) {
        const context = new AudioContext();
        this.context = context;
        this.effects = context.createGain();
        this.music = new BoardMusic(context, this.scene);
        this.effects.connect(context.destination);
        this.configure(this.settings);
      }
      if (this.context.state !== 'running') {
        void this.context
          .resume()
          .then(() => this.resumeMusic())
          .catch(() => {});
      } else {
        this.resumeMusic();
      }
    } catch {
      // Web Audio 非対応・再生拒否の場合もゲーム操作は通す。
    }
  }

  configure(settings: SoundSettings) {
    this.settings = settings;
    if (!this.effects || !this.music) return;
    this.effects.gain.value = settings.effectsMuted ? 0 : settings.effects / 100;
    this.music.setVolume(settings.musicMuted ? 0 : settings.music / 100);
    if (!this.effects.gain.value) {
      this.stop('motion');
      this.stop('selection');
      this.stop('result');
      this.stop('celebration');
    }
  }

  play(effect: Effect, channel: 'motion' | 'selection' | 'result') {
    const context = this.context;
    if (!context || context.state !== 'running' || !this.effects?.gain.value || document.hidden)
      return;
    try {
      const buffer = this.buffers.get(effect) ?? createEffect(context, effect);
      this.buffers.set(effect, buffer);
      // 「短め」で次の行がすぐに出ても、到着のベルや優勝の花火の余韻を切らない。
      if (effect === 'reward' || effect === 'victory') {
        this.stop('result');
        this.start('celebration', buffer, this.effects);
      } else {
        this.start(channel, buffer, this.effects);
      }
    } catch {
      // 再生に失敗しても進行を妨げない。
    }
  }

  setMusic(scene: MusicScene) {
    this.scene = scene;
    this.music?.select(scene);
  }

  resumeMusic() {
    void this.music?.play();
  }

  private start(channel: Channel, buffer: AudioBuffer, output: GainNode) {
    this.stop(channel);
    const source = output.context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    source.onended = () => {
      if (this.sources.get(channel) === source) this.sources.delete(channel);
      source.disconnect();
    };
    source.start();
    this.sources.set(channel, source);
  }

  stop(channel: Channel) {
    const source = this.sources.get(channel);
    if (!source) return;
    this.sources.delete(channel);
    source.stop();
    source.disconnect();
  }

  stopAll() {
    this.music?.pause();
    for (const channel of this.sources.keys()) this.stop(channel);
  }

  dispose() {
    this.stopAll();
    this.buffers.clear();
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined;
    this.effects = undefined;
    this.music = undefined;
  }
}
