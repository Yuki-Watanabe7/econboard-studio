import type { LineStub, LineStyle } from '../map/routeModel';

/**
 * 東京地下鉄シナリオの路線色。乗客が見慣れた路線ごとの色合いに近づけ、明るい盤面で
 * 読めるよう明度を調整した独自の指定。事業者のロゴ・駅ナンバリングの図案は使わず、
 * 記号はゲーム独自の角丸の札で描く(記号の文字は駅番号の英字から作る)。
 */
export const TOKYO_LINE_STYLES: Record<string, LineStyle> = {
  銀座線: { color: '#f39700' },
  丸ノ内線: { color: '#e60012' },
  日比谷線: { color: '#8c9ca6' },
  東西線: { color: '#009bbf' },
  千代田線: { color: '#00a650' },
  有楽町線: { color: '#bf9b55' },
  半蔵門線: { color: '#8f76d6' },
  南北線: { color: '#00ac9b' },
  副都心線: { color: '#9c5e31' },
  浅草線: { color: '#e85298' },
  三田線: { color: '#0079c2' },
  新宿線: { color: '#6cbb5a' },
  大江戸線: { color: '#b6007a' },
};

/** 23区の外へ線路が続く端(データの README「区外は…」に対応) */
export const TOKYO_LINE_STUBS: LineStub[] = [
  { lineId: '東西線', stationNumber: 'T17', label: '区外へ' },
  { lineId: '有楽町線', stationNumber: 'Y02', label: '区外へ' },
  { lineId: '副都心線', stationNumber: 'F02', label: '区外へ' },
  { lineId: '新宿線', stationNumber: 'S20', label: '区外へ' },
];
