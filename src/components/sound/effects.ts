/** 本作専用の短い効果音。録音やゲームの乱数を使わず、打音・摩擦音と共鳴を重ねる。 */
export type Effect =
  | 'select'
  | 'roll'
  | 'land'
  | 'depart'
  | 'rail'
  | 'arrive'
  | 'purchase'
  | 'item'
  | 'reward'
  | 'victory'
  | 'gain'
  | 'loss'
  | 'warning'
  | 'news';

export function createEffect(context: AudioContext, effect: Effect): AudioBuffer {
  const rate = 24000;
  const samples = new Float32Array(rate * (effect === 'victory' ? 2 : 1));
  let length = 0;
  // 短い立ち上がりの後に減衰。周波数を滑らかに変えて、動きの向きを表す。
  function layer(at: number, seconds: number, from: number, to: number, level: number, noise = 0) {
    const start = Math.round(at * rate);
    const count = Math.round(seconds * rate);
    length = Math.max(length, start + count);
    let phase = 0;
    let grain = 17 + start;
    let friction = 0;
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      phase += (2 * Math.PI * (from + (to - from) * progress)) / rate;
      grain = (grain * 16807) % 2147483647;
      friction = 0.72 * friction + 0.28 * (grain / 1073741824 - 1);
      const envelope = Math.min(1, i / 48) * (1 - progress) ** 2;
      samples[start + i] += level * envelope * ((1 - noise) * Math.sin(phase) + noise * friction);
    }
  }
  // 不規則に散る金属片のような高い響き。後ろほど粒を小さくする。
  function sparkle(at: number, count: number) {
    for (let i = 0; i < count; i++) {
      const time = at + i * 0.047 + (i % 3) * 0.012;
      const frequency = 1470 + ((i * 853) % 2171);
      layer(time, 0.28, frequency, frequency * 1.035, 0.096 * (1 - i / count));
    }
  }
  switch (effect) {
    case 'select':
      layer(0, 0.075, 810, 560, 0.2, 0.2);
      break;
    case 'roll':
      for (const [i, time] of [0, 0.048, 0.13, 0.21, 0.32, 0.46, 0.63, 0.8].entries()) {
        layer(time, 0.09, 430 + (i % 3) * 86, 240, 0.39, 0.54);
      }
      break;
    case 'land':
      layer(0, 0.14, 320, 125, 0.42, 0.28);
      layer(0.024, 0.08, 740, 520, 0.16);
      break;
    case 'depart':
      layer(0, 0.45, 122, 360, 0.22, 0.3);
      layer(0.015, 0.38, 670, 1080, 0.09);
      break;
    case 'rail':
      layer(0, 0.11, 165, 90, 0.28, 0.55);
      layer(0.082, 0.12, 240, 104, 0.24, 0.6);
      break;
    case 'arrive':
      layer(0, 0.25, 940, 260, 0.14, 0.58);
      layer(0.045, 0.15, 190, 88, 0.32, 0.25);
      break;
    case 'purchase':
      layer(0, 0.12, 240, 120, 0.36, 0.35);
      layer(0.06, 0.27, 1440, 1390, 0.2);
      break;
    case 'item':
      layer(0, 0.19, 440, 1600, 0.23);
      layer(0.06, 0.22, 1200, 1930, 0.12);
      break;
    case 'reward':
      // 目的地のベル。上向きの光沢音に、金属の打音と長い余韻を重ねる。
      layer(0, 0.17, 350, 128, 0.3, 0.35);
      layer(0, 0.34, 390, 1650, 0.23);
      layer(0.09, 0.83, 924, 922, 0.28);
      layer(0.09, 0.64, 2231, 2226, 0.12);
      layer(0.092, 0.42, 3740, 3710, 0.065);
      sparkle(0.15, 11);
      break;
    case 'victory':
      // 優勝発表。打ち上げの風切り音、大小の花火、降り注ぐ火花の順に広がる。
      layer(0, 0.22, 216, 72, 0.45, 0.28);
      layer(0, 0.58, 460, 2260, 0.25, 0.18);
      layer(0.08, 0.56, 940, 2760, 0.18);
      for (const [at, pitch] of [
        [0.27, 195],
        [0.64, 153],
      ]) {
        layer(at, 0.56, pitch, 58, 0.4, 0.21);
        layer(at, 0.83, 0, 0, 0.54, 1);
        sparkle(at + 0.028, 10);
      }
      layer(0.66, 1.2, 1170, 1164, 0.23);
      layer(0.66, 0.95, 2610, 2596, 0.1);
      sparkle(1.01, 14);
      break;
    case 'gain':
      layer(0, 0.27, 780, 1450, 0.24);
      layer(0.04, 0.29, 1810, 2010, 0.12);
      break;
    case 'loss':
      layer(0, 0.37, 470, 108, 0.32);
      layer(0.025, 0.32, 350, 83, 0.16, 0.38);
      break;
    case 'warning':
      layer(0, 0.34, 250, 160, 0.3);
      layer(0, 0.29, 265, 175, 0.21);
      break;
    case 'news':
      layer(0, 0.18, 580, 580, 0.18, 0.16);
      layer(0.03, 0.18, 1180, 1180, 0.08);
      break;
  }
  const buffer = context.createBuffer(1, length, rate);
  buffer.copyToChannel(samples.subarray(0, length), 0);
  return buffer;
}
