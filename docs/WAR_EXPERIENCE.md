# Wars: called wars, surrender terms and overseas campaigns

[日本語](WAR_EXPERIENCE.ja.md)

This page describes how wars join up, how they end, and how nations fight across the sea.

## Called wars end with the war that called them

Allies, faction members, overlords and secret-pact partners that join a war get a war of their own with the enemy. `linkCalledWar` (`src/sim/called-wars.ts`) records the root of the call chain in `WarState.parentWarId`. A joined war between nations with no shared land border is **nominal** (`WarState.nominal`).

- When the root war ends, `updateCalledWarEndings` (first step of every slow tick) ends each joined war with a status-quo peace. A joined war that has turned into real fighting (3 or more districts occupied between its parties) drops the link and goes on alone.
- Nominal wars do not count as wars that tie a nation down when it weighs a new declaration (`strategic-threat-observation.ts`).
- The Ongoing Wars panel hides nominal wars and shows them as "+N allied" on their root war.

## Surrender

`updateSurrender` (`src/sim/surrender.ts`) judges defeat against the nation's strength when its current spell of war began (`NationRuntime.warBaseline`, `src/sim/war-baseline.ts`): capital falls, cities and units lost in earlier wars no longer count.

| Situation | Outcome |
| --- | --- |
| No army left, or every district occupied | Partition: every province goes to the victors by war contribution |
| Surrender score reached with 75% occupied, or 50% occupied after the capital fell in this war | Partition |
| Surrender score reached otherwise | Cession: provinces at least half held by an enemy go to that enemy (at least the most-held one), but only those that join the enemy's land without splitting the loser (`getPeaceBorderIssue`); a main victor 3 times stronger also makes the loser a subject; every war of the loser ends in peace |

`WorldState.surrenderOutcomes` counts partitions, cessions and vassalizations.

```mermaid
flowchart TD
  S[surrender score >= 1, or no army, or fully occupied] --> D{crushed?}
  D -->|no army / fully occupied / heavy occupation| P[partition]
  D -->|otherwise| C[cede held provinces]
  C --> V{victor 3x stronger?}
  V -->|yes| SUB[loser becomes subject]
  V -->|no| PEACE[peace with every enemy]
  SUB --> PEACE
```

### Enclaves

Every 180 days `updateEnclaveAbsorption` (`src/sim/enclave-absorption.ts`) hands each enclave to the country around it. An enclave is a piece of a country with no coast, cut off from its capital, whose every foreign neighbour is one other country. It stays while the two are at war, and the player's own enclaves are never given away.

## Overseas campaigns

- **Ship speed**: transports and warships take 20 days per sea zone (was 75), so a crossing fits inside a war's window.
- **Standing sealift** (`src/sim/sealift-program.ts`): every 3 slow ticks, a nation at war with, in crisis with, or tense (50+) with a coastal nation it does not border commissions one transport (5 treasury) until it holds `clamp(land units / 25, 2, 8)`, then escorts up to half that number.
- **Beach landings**: landing plans weigh the enemy's ports first and then up to 6 open beaches nearest its cities (`getLandingSites` in `src/sim/amphibious.ts`). A beach is worth 12 instead of a port's 30, since it has no harbour.
- **War odds** (`src/sim/war-odds.ts`): war declarations and crises scale the strength ratio by the combat edge of the research gap (as in battle) and, without a land border, by the share of the army the transports can ferry in 3 waves (at least 35%).
- Bridgehead statistics count only enemy districts occupied from the bridgehead.

## Measuring

```sh
npm run diagnose:war-experience -- japan-scale 822748319796 15
npm run diagnose:war-experience -- world-map 822748319788 15
```

The diagnostic (`test/diagnostics/WarExperience.ts`) runs the default world for the given years and prints wars, called and idle wars, eliminations, surrender outcomes and every landing stage.

| World (15 years) | Wars | Idle wars | Landings launched | Beachheads won | Eliminations | Cessions |
| --- | --- | --- | --- | --- | --- | --- |
| World Map 822748319788, before | 76 | 53 | 4 | 0 | 9 | – |
| World Map 822748319788, after | 42 | 21 | 18 | 9 | 11 | 1 |
| Japan Scale 822748319796, before | 14 | 6 | 1 | 0 | 7 | – |
| Japan Scale 822748319796, after | 14 | 4 | 5 | 2 | 7 | 2 |

Single runs; histories diverge after the first changed decision, so the numbers show direction, not precise effect sizes. Long stalemates remain (the longest World Map war still lasts about 2,260 days).
