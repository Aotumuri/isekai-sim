# GUIレイアウト

画面は固定の領域に分け、パネルが重ならないようにしている。

| 領域 | 内容 | ソース |
| --- | --- | --- |
| 上部バー | 世界の日付、一時停止、速度 − / +、世界の緊張度ゲージ（`src/sim/world-tension.ts`）、外交・研究ドロワーのボタン、ヘルプ、パネル非表示 | `src/app/top-bar.ts` |
| 左ドック | 最大国ランキング、勢力の推移グラフ（30日間隔の2サンプル後に表示）、進行中の戦争、折りたたみ式の記録の殿堂 | `src/app/ranking-panel.ts`, `src/app/power-history-panel.ts`, `src/app/war-panel.ts`, `src/app/records-panel.ts` |
| 右上 | 地図モード、表示設定、凡例 | `src/app/map-controls.ts` |
| 右下 | 世界年代記 | `src/app/chronicle-panel.ts` |
| 右端 | 国情報サイドバー（キャンバス）。DOMのドックは `--ui-right` で左へ寄る | `src/render/nation-info-bar.ts` |
| 左ドロワー | 外交・研究（同時に開けるのは1つ） | `src/app/society-panel.ts` |

ルール（`src/app/layout.ts`、`src/style.css`）:

- ドロワーを開くと `body.drawer-open` が付き、左ドックは隠れてドロワーに置き換わる。右側のドック（地図操作・年代記・バナー）は、開いたドロワーやサイドバーとぶつかる場合に自動で隠れ（`yieldDocksToDrawer`）、余裕ができると戻る。
- 没入モード（ボタンまたはHキー）で、薄いボタン以外をすべて隠して地図だけを眺められる。
- キー操作の説明は常時表示ではなく、ヘルプ（`?`）のポップアップに入れた。
- 国家サイドバーが右ドックを左へ押し、狭い画面で左ドックと重なる場合は、左ドックのほうが場所を譲り（`yieldDockToDocks`）、余裕ができると戻る。サイドバーが開いている間は、上部バーが緊張度ゲージとキー表示を省き（`.ui-sidebar-open`）、ボタンが折り返さないようにする。
- サイドバーの概要には、国是（方針）と思想が先頭に表示される。
