import type { MusicScene } from './cues';

/** 盤面で使う1曲だけを保持する。音量0・タブ非表示からは続きの位置に戻す。 */
export class BoardMusic {
  private buffer?: AudioBuffer;
  private loading?: AbortController;
  private failed = false;
  private source?: AudioBufferSourceNode;
  private offset = 0;
  private startedAt = 0;
  private volume = 0;
  private readonly output: GainNode;

  constructor(
    private context: AudioContext,
    private scene: MusicScene,
  ) {
    this.output = context.createGain();
    this.output.connect(context.destination);
  }

  select(scene: MusicScene) {
    if (this.scene === scene) return;
    this.pause();
    this.scene = scene;
    this.buffer = undefined;
    this.offset = 0;
    void this.play();
  }

  setVolume(volume: number) {
    if (this.volume === volume) return;
    this.volume = volume;
    if (!volume) this.pause();
    else if (this.source) {
      const now = this.context.currentTime;
      this.output.gain.cancelScheduledValues(now);
      this.output.gain.setTargetAtTime(volume, now, 0.03);
    } else void this.play();
  }

  async play() {
    const context = this.context;
    if (
      this.source ||
      this.loading ||
      this.failed ||
      !this.volume ||
      document.hidden ||
      context.state !== 'running'
    )
      return;
    const request = new AbortController();
    this.loading = request;
    try {
      if (!this.buffer) {
        const url = `${import.meta.env.BASE_URL}music/${this.scene}.mp3`;
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error('BGM を取得できません');
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        // デコード自体は取り消せない。古い場面や閉じた盤面の音を復活させない。
        if (request.signal.aborted) return;
        this.buffer = buffer;
      }
      if (document.hidden || context.state !== 'running') return;
      const source = context.createBufferSource();
      source.buffer = this.buffer;
      source.loop = true;
      source.connect(this.output);
      const now = context.currentTime;
      const gain = this.output.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(0, now);
      // 結果曲は冒頭の和音から聴こえるよう、立ち上がりだけ短くする。
      gain.linearRampToValueAtTime(this.volume, now + (this.scene === 'skyline' ? 0.08 : 0.35));
      source.start(now, this.offset);
      this.startedAt = now;
      this.source = source;
    } catch {
      // 通信失敗時、クリックのたびに取り直さず、ミュート解除や場面変更で再試行する。
      if (!request.signal.aborted) this.failed = true;
    } finally {
      if (this.loading === request) this.loading = undefined;
    }
  }

  pause() {
    this.failed = false;
    this.loading?.abort();
    this.loading = undefined;
    if (!this.source || !this.buffer) return;
    this.offset = (this.offset + this.context.currentTime - this.startedAt) % this.buffer.duration;
    this.source.stop();
    this.source.disconnect();
    this.source = undefined;
  }
}
