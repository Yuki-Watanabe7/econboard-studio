# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

編集可能な経済ボードゲーム基盤(エンジン)。路線上を移動・物件購入・決算・総資産を競うターン制ゲーム。既存市販ゲームのクローンではないため、**既存作品の固有名詞・キャラクター・カード名・演出は使用しない**こと。サンプルデータはすべて架空都市「エコノポリス」のもの。

技術スタック: React + TypeScript + Vite + boardgame.io + Zod + Vitest。UI は SVG 描画のみ(ゲームエンジン非依存)。

## コマンド

```bash
npm run dev          # 開発サーバ (http://localhost:5173)
npm run test         # 全テスト実行 (Vitest)
npx vitest run src/game/__tests__/trade.test.ts   # 単一テストファイル
npx vitest run -t "テスト名の一部"                  # テスト名で絞り込み
npm run lint         # ESLint (flat config)
npm run build        # tsc -b + vite build
npm run format       # Prettier 整形(コミット前に実行推奨)
```

## アーキテクチャ(最重要)

本体は「画面」ではなく「ゲーム状態遷移モデル」。レイヤー間の依存方向を必ず守る:

```
data/ (編集対象データ) → rules/ (純粋関数) → game.ts (boardgame.io 統合) → components/ (React UI)
```

1. **`src/game/rules/`** — すべてのゲームルールは純粋関数。`GameState` を受け取り、新しい `GameState` を返すか `{ ok: false, reason }`(`RuleResult` 型)を返す。**boardgame.io / React / DOM に依存させないこと。** 乱数は関数注入(`rollDice(random)`)。
2. **`src/game/game.ts`** — boardgame.io の move 定義のみ。ルールを書かない。純粋関数を呼び、失敗時に `INVALID_MOVE` へ変換するだけの薄い層。
3. **`src/components/`** — 表示層。状態の解釈・変更をここに書かない。シナリオ固有の外観(盤面の背景イラスト・路線色・紹介文)は `components/scenery/` にシナリオ ID で登録し、ゲームデータには持たせない。未登録のシナリオは共通の外観で表示される。駒・物件の業種・アイテムの絵柄は `components/art/` の共通部品(シナリオ非依存。物件は業種、アイテムは効果の種類の単位で再利用)を使い、盤面とパネルで同じ絵柄にそろえる(駅種別の形とピクトグラムは `StationMark.tsx`)。地図表示の計算(路線の組み立て・パン/ズーム・駅名配置・駒の並べ方・駅検索)は `components/map/` の純粋関数に置き、`__tests__/` で検証する。手番の演出(立体のサイコロ・移動・手番の切り替え・演出の設定・連打防止)は `components/turn/` に置く。演出は表示だけの状態で、出目は必ず `GameState.lastDiceRolls` を使い、乱数を使わない(サイコロの向き・長さは `turn/motion.ts`、移動の長さ・進み具合・きっかけの判定は `turn/travel.ts` の純粋関数)。移動の演出は `moveTo` で到着が確定した後に、`rules/movement.ts` の `findMovePaths` が復元した経路(下見と同じもの)を見せるだけで、途中の駅で効果を起こしたり move を送り直したりしない。駒が着くまでは移動前の状態(`useTravel` の `before`)を画面に見せる。行動結果の表示(結果の帯・目的地の強調・所持金の増減札)は `components/results/` に置く。結果の行は、表示中の状態の前後で増えたログの `detail`(`GameLogDetail`)から純粋関数で組み立て(`results/results.ts`)、ルールの再実行やログ文言の解析はしない。出し終えていない行はログ・最新のできごとにも出さず(`revealedLogLimit`)、目的地の切り替えは「次の目的地」の行を出すまで待つ(`heldDestination`)。保有資産・物件の詳細表示(資産パネル・物件の金額表示・駅の物件一覧・取引金額の候補)は `components/assets/` に置き、数字は `rules/holdings.ts` の純粋関数(`appraiseProperty` / `buildHoldings`)から得る。価格(購入額)・評価額(総資産に入る額。イベントの倍率込み)・年間収益は別の値として扱う。「今できる操作とできない理由」は表示層で判定せず `rules/turnActions.ts` を使う(物件購入・ショップ・取引は `getPropertyActions` / `getShopActions` / `getTradeActions` / `checkTradeProposal`)。購入・ショップ・取引の操作も、手番の操作と同じ連打防止(`useInputLock`)を通す。配色などの共通の値は `styles/app.css` の CSS 変数。

新ルールを追加するときは: rules/ に純粋関数 + `__tests__/` にテスト → game.ts に move を追加 → UI に配線、の順。

## ドメインモデルの約束事

- 全データは JSON シリアライズ可能なプレーンオブジェクト。ID 文字列で相互参照(オブジェクト参照禁止)。型は `src/game/types.ts` に集約。
- プレイヤー ID は boardgame.io の playerID(`'0'`〜`'3'`)と一致させている。
- **駅の `connectedStationIds` / `propertyIds` は手書きしない。** `sampleData.ts` の `buildStations` が routes / properties から自動導出する。マップ編集は `src/game/data/`(regions / stations / routes / properties / events)のみ変更する。
- データ整合性は `schema.ts` の Zod スキーマ + `validateGameData`(ID 参照検査)で担保し、`__tests__/data.test.ts` が常時検証。データを編集したらこのテストが安全網になる。
- 時間進行: 全プレイヤー手番一巡 = 1ヶ月(`settlement.ts` の `advanceMonth`)。月次処理で経済 modifier の期限切れ除去、3月末に年次決算(`settleYear`)で物件収益を支払う。経済イベントは適用時に期限付き `EconomicModifier` になり、収益率/評価額に倍率で効く。
- 商圏・産業の相乗効果(`rules/synergy.ts`)は状態に保存せず、所有と経済イベントから毎回求める。収益率にだけ効き(評価額には効かない)、月末の計上・見込み・資産表示が同じ関数を使う。地域・業種・駅 ID だけで判定し、シナリオ固有の駅名をルールに書かない。購入・取引・破産のように所有者を替えるルールを足すときは `logSynergyChanges` で段階の変化を記録する。
- 画面に結果を見せたいログには、`addLog` の最後の引数で小さな構造化データ `GameLogDetail`(種類・プレイヤー ID・金額・ID 参照のみ。`types.ts`)を添える。文言(`message`)は人が読むためのもので、画面の判定に使わない。
- ログ ID・トレード ID は `GameState` 内のカウンタ(`nextLogId` / `nextTradeOfferId`)で採番する(純粋性維持のため `Date.now()` 等は使わない)。サイコロを振った回数 `diceRollCount` も同様のカウンタで、画面はこの値の変化でサイコロの演出を始める(出目が同じ振り直しでも区別できる)。

## 現状の制約(意図的な設計)

- ローカル(ホットシート)専用。トレードの受諾/拒否も同一画面から操作するため、move 呼び出し元の playerID 権限検証は行っていない。マルチプレイヤー化の際に stage / playerID 検証を導入する予定。
- 経済イベントはイベント駅(`stationType: 'event'`)到着時に自動発生する(`rules/stationEffects.ts` の `resolveStationArrival`、選択は一様ランダム)。DebugPanel からの手動発火(`triggerEconomicEvent` move)はデバッグ用として併存し、URL に `?debug=1` を付けたときだけ開ける(通常プレイでは入口も出さない)。
- テストは `environment: 'node'` で動く(DOM 不要のルールテストが中心)。UI テストを追加する場合は jsdom の導入が必要。
