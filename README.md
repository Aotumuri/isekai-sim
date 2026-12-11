# isekai-sim

[日本語](README.ja.md)

`isekai-sim` is an autonomous fictional-world and geopolitical history simulator. Hundreds of nations can wage war, negotiate, trade, research, and change governments on their own while you watch the world map evolve. The current phase is the **Observation Kit**: you observe and investigate a world that runs without you. See [the project vision](docs/PROJECT_VISION.md) and [the simulation-time policy](docs/SIMULATION_TIME.md).

While watching, the screen shows a top bar (date, pause, speed), the map, a **Largest Nations** ranking and an **Ongoing Wars** list (left dock), and a **World Chronicle** headline feed (bottom right) with auto-follow, auto-pace, per-nation filtering, and toast banners. See [GUI Layout](docs/GUI_LAYOUT.md), [World Chronicle](docs/WORLD_CHRONICLE.md) and [Largest Nations Panel](docs/RANKING_PANEL.md). Nations also have named rulers, forms of government, federations and governorates: see [Rulers](docs/RULERS.md), [Federations](docs/FEDERATIONS.md), [Governorates](docs/GOVERNORATES.md), [Tributary system](docs/TRIBUTARY_SYSTEM.md), [Holy orders](docs/HOLY_ORDERS.md), [National unification](docs/NATIONAL_UNIFICATION.md) and [Natural events](docs/HARVEST_WEATHER.md). Spectator extras (front-line animation, a cinematic camera on `V`, a timelapse timeline on `T`) are described in [Spectator views](docs/SPECTATOR_VIEWS.md). Trade drives prices, trade hubs, tolls and blockades, booms and depressions, merchant guilds and mercenaries: see [Commerce](docs/COMMERCE.md). A running list of the world-history features added so far (arms races, rivalries, resistance pledges, climate eras, pilgrimages and more) is kept in the [Idea backlog](docs/IDEA_BACKLOG.md).

How alliance calls, surrender terms and overseas landings work is described in [Wars](docs/WAR_EXPERIENCE.md).

Unclaimed frontier lands, expeditions, colonies, pirates and sea power are described in [Exploration, colonies and sea power](docs/COLONIZATION.md).

Religions, culture spheres and great people are described in [Religion, culture and great people](docs/RELIGION_AND_CULTURE.md).

## Setup

```bash
git clone https://github.com/Aotumuri/isekai-sim.git
cd isekai-sim
npm install
```

## Running (second time and later)

```bash
npm run dev
```

Open `http://localhost:5173/?map=world-map` (or `?map=japan-scale`). Speed keys: `[` and `]` change speed, number keys select a speed.

In development mode, add `&scenario=war` (for example `?map=japan-scale&scenario=war`) to start four wars a few seconds after load, which is handy for checking war displays and chronicle headlines.

Likewise `&scenario=federation` federates two neighbouring nations a couple of seconds after load, so the federal border lines can be checked.

## Important CLIs

| Command | Purpose |
| --- | --- |
| `npm test` | Type check and run all regression tests |
| `npm run build` | Production build |
| `npm run benchmark:quick` | Deterministic performance benchmark |
| `node --import tsx test/diagnostics/long-term-world.ts quick <seed> <day>...` | Long-run world diagnostics |
| `npm run diagnose:war-experience -- japan-scale\|world-map <seed> <years>` | Wars, surrender outcomes and landings over a run (see [Wars](docs/WAR_EXPERIENCE.md)) |
| `node --expose-gc --import tsx test/diagnostics/many-nation-war.ts <seed> <pairs> <days>` | Many-nation wartime CPU and memory measurement |
| `node --import tsx test/diagnostics/fragmentation-control.ts natural\|restricted\|famine\|combined <seed> <days>` | Regional fragmentation control cases |

Research notes live in [ResearchNotes](ResearchNotes/).
