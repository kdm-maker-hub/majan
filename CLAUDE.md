# CLAUDE.md — 麻雀成績管理アプリ（majan）

このファイルは開発の前提をまとめたもの。作業を始める前に必ず読むこと。
**このリポジトリは公開（public）。** 秘密情報やメンバーの個人情報は書かない（下の「公開リポジトリのルール」を参照）。

## 目的
約10人の麻雀仲間向けのアプリ。対局後の順位精算、チップとお金の精算、メンバー別の成績・分析をスマホで扱う。

## 構成
- `index.html` … アプリ本体。単一ファイル、バニラJS、モバイル優先。外部依存は CDN の Chart.js と Firebase compat SDK のみ
- `firestore.rules` … Firestore セキュリティルール（v2.8）
- `firebase.json` … エミュレータ設定
- `tests/rules.test.js` … ルールの単体テスト（エミュレータ）
- `tests/appshape.test.js` … index.html が作るデータがルールを通るかの結合テスト（エミュレータ＋jsdom）
- `tests/calc.test.js` … 計算エンジン・日付・データ正規化・入力フォームの単体テスト（jsdom のみ。Java 不要）
- `.github/workflows/test.yml` … プルリクエストと main への push で上の3種のテストを自動実行（GitHub Actions）
- `docs/セットアップ手順.md` … 非エンジニア向けの Firebase 設定・公開手順
- `docs/実機テストチェックリスト.md` … 実機確認用

公開：GitHub Pages（main ブランチのルート）→ https://kdm-maker-hub.github.io/majan/
main に push すると数分で公開ページが更新される。**メンバーが使っているので、壊れた状態で main に push しないこと。**

## 保存層
- `FIREBASE_CONFIG` が未設定 → ローカルモード（localStorage）
- 設定あり＋匿名認証成功 → Firestore リアルタイム同期（オフライン永続化あり）
- Firestore 構造：`rooms/{部屋キー}` に settings、サブコレクション `members` / `games` / `chips`
- 部屋キーは HTML に書かない。アプリの設定画面で発行し、招待リンクで共有する
- 削除は論理削除（`deleted:true`）。物理削除はルールで禁止

## 計算仕様（ハウスルール）
- 点数入力は「各自の最終持ち点」のみ（符・翻の計算機能は持たない）
- 素点 = (最終持ち点 − 返し点) / 1000、＋着順ウマ、1着にオカ
- 飛び：飛んだ人 → 飛ばした人へ tobiBonus（既定10）。飛んだら終了だが、マイナス点のまま計算
- 焼き鳥：該当者が yakitoriPenalty（既定30）を払い、非該当者で山分け。端数はトップで調整
- 合計は常に ±0（ゼロサム）を維持する
- 同点は席順（東南西北）が上の人を上位とする
- 対局日の既定値は端末のローカル日付。朝6時より前は前日扱い（深夜をまたぐ対局を同じ日の精算にまとめる。`DAY_ROLLOVER_HOUR`）
- 金額 = 最終pt × レート（半荘ごとに保持）。端数丸め（1/10/100円）の差額はトップで調整
- チップは半荘ごとではなく日次でまとめて記録（枚数 × 単価）。収支に合算する
- 既定値：4人 25000/30000、ウマ [20,10,-10,-20]／3人 35000/40000、ウマ [15,0,-15]／飛び10／焼き鳥30／レート50円／チップ100円
- ルールとチップ単価は半荘・日次記録ごとにスナップショットとして保存する（後から設定を変えても過去の成績は変わらない）

## Firestore ルール v2.8 の要点
- ログイン（匿名可）した端末だけが読み書きでき、部屋キー（16〜64文字の英数字・_・-）を知っている人だけがその部屋に届く
- games.results の各要素：memberId / name / finalScore / yakitori / rank / uma / oka / tobi / yaki / finalPts / money のみ（memberId と finalPts は必須）
- chips.entries：上限16件。memberId / name / chips / money のみ
- rules マップ：n / startPts / returnPts / uma / tobiBonus / yakitoriPenalty / moneyRound のみ
- index.html で保存するデータの形を変えたら、必ず firestore.rules と tests を合わせて更新する
- クラウドから受け取ったデータとバックアップ読み込みは `normalizeGame / normalizeChip / normalizeMember / normalizeSettings` で整形してから使う。形を変えたらここも更新する（設定は未知の項目を残す）

## 決定済みの方針（再提案しない）
- 「最終ポイント（例：+31）を直接入力する機能」は入れない。飛び・焼き鳥などの局イベントが残らず、分析が欠けるため
- ホスティングは GitHub Pages（公開リポジトリ）

## 今後の候補
- 実機テスト（docs/実機テストチェックリスト.md）
- Google ログイン化
- 和了率など局単位の指標（入力の手間が増えるので要検討）

## テスト
```
npm install
npm run test:calc # 計算・入力フォーム（Java 不要・数秒）
npm test          # ルール単体
npm run test:app  # アプリのデータ形状 × ルール
```
`test` と `test:app` は Firebase エミュレータを使う（Java が必要）。プルリクエストでは GitHub Actions が3種とも自動で実行する。

## 公開リポジトリのルール
入れてはいけないもの：
- Firebase の管理者用の鍵（サービスアカウント JSON）、パスワード、トークン
- 部屋キー、招待リンク
- 実際のメンバーの本名や成績データ（サンプルデータは架空の名前のみ）

入れてよいもの：`FIREBASE_CONFIG` の apiKey などクライアント用の設定値（もともとブラウザに公開される値で、データはルールで守る）。

## 開発の進め方
- 作業ごとにコミットする。メッセージは日本語でよい
- バージョン表記は index.html のフッター（「麻雀成績管理アプリ • vX.Y」）を更新する
- ユーザーへの報告では「報告」と「依頼」を分け、抽象から具体の順に書く。操作を頼むときは、ファイル名・場所・画面の日本語表記を具体的に示す
