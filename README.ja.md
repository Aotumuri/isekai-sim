# isekai-sim

[English](README.md)

`isekai-sim` は、架空世界と地政学的な歴史を自律的に進めるシミュレータです。数百の国家が、人の操作なしに戦争・交渉・貿易・研究・政権交代を行い、その歴史を世界地図の上で観察できます。現在の段階は **Observation Kit** で、人は世界を観察・調査する立場です。[プロジェクトの構想](docs/PROJECT_VISION.md)と[シミュレーション時間の方針](docs/SIMULATION_TIME.md)を参照してください。

観戦中の画面には、上部バー（日付・一時停止・速度）、地図、左側の**最大国ランキング**と**進行中の戦争**、右下の**世界年代記**（自動追従、自動ペース調整、国ごとの絞り込み、トースト通知つき）が表示されます。[GUIレイアウト](docs/GUI_LAYOUT.ja.md)、[世界年代記](docs/WORLD_CHRONICLE.ja.md)と[最大国ランキングパネル](docs/RANKING_PANEL.ja.md)を参照してください。国には名前つきの君主、統治形態、連邦、総督府もあります。[君主と継承](docs/RULERS.ja.md)、[連邦](docs/FEDERATIONS.ja.md)、[総督府](docs/GOVERNORATES.ja.md)、[朝貢体制](docs/TRIBUTARY_SYSTEM.ja.md)、[宗教騎士団](docs/HOLY_ORDERS.ja.md)、[民族統一](docs/NATIONAL_UNIFICATION.ja.md)、[自然現象](docs/HARVEST_WEATHER.ja.md)を参照してください。 前線アニメーション、`V`キーのシネマカメラ、`T`キーのタイムラプス年表は[観戦ビュー](docs/SPECTATOR_VIEWS.ja.md)を参照してください。交易は、価格、交易拠点、通行料と封鎖、好不況、商人ギルド、傭兵団を生みます。[商業](docs/COMMERCE.ja.md)を参照してください。 これまでに加えた歴史まわりの機能（軍拡競争、宿命の敵、徹底抗戦、気候の時代、巡礼など）の一覧は[アイデア一覧](docs/IDEA_BACKLOG.ja.md)にあります。

同盟の参戦、降伏の条件、渡海上陸の仕組みは[戦争](docs/WAR_EXPERIENCE.ja.md)にあります。

無主地・探検・植民地・海賊・海軍力は[探検・植民地・海軍力](docs/COLONIZATION.ja.md)にあります。

宗教・文化圏・偉人は[宗教・文化・偉人](docs/RELIGION_AND_CULTURE.ja.md)にあります。

## セットアップ

```bash
git clone https://github.com/Aotumuri/isekai-sim.git
cd isekai-sim
npm install
```

## 2回目以降の起動

```bash
npm run dev
```

`http://localhost:5173/?map=world-map`（または `?map=japan-scale`）を開きます。速度は `[` と `]` で変更し、数字キーで速度を選べます。

開発モードでは、URL に `&scenario=war`（例: `?map=japan-scale&scenario=war`）を付けると、読み込みの数秒後に 4 つの戦争が始まります。戦争表示や年代記の見出しの確認に便利です。

同様に `&scenario=federation` を付けると、読み込みの数秒後に隣接する2国が連邦を結成し、連邦の境界線を確認できます。

## 主な CLI

| コマンド | 用途 |
| --- | --- |
| `npm test` | 型検査と全回帰テスト |
| `npm run build` | 本番ビルド |
| `npm run benchmark:quick` | 決定的な性能ベンチマーク |
| `node --import tsx test/diagnostics/long-term-world.ts quick <seed> <day>...` | 長期の世界診断 |
| `npm run diagnose:war-experience -- japan-scale\|world-map <seed> <years>` | 戦争・降伏の結果・上陸の計測（[戦争](docs/WAR_EXPERIENCE.ja.md)） |
| `node --expose-gc --import tsx test/diagnostics/many-nation-war.ts <seed> <組数> <日数>` | 多国の戦時の CPU・メモリ計測 |
| `node --import tsx test/diagnostics/fragmentation-control.ts natural\|restricted\|famine\|combined <seed> <日数>` | 地域分裂の制御ケース |

調査記録は [ResearchNotes](ResearchNotes/) にあります。
