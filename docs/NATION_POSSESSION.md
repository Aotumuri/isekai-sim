# Nation possession (command deck)

Possession lets a person rule one nation inside the running world. Fully idle observation stays the default; possession starts only when **Take control** is pressed on a selected nation.

## Design goals

- One panel, few decisions. Everything that can be automated is left to the AI by default.
- The map is the controller: clicking a nation or a district decides what the panel offers.
- The old multi-tab ministries are still there, but one button away (**Open ministries (advanced)**).

## The command deck (`src/app/possession-deck.ts`)

| Section | Purpose |
| --- | --- |
| Header | Nation, province count, war count, **Return to observer mode** |
| Stat strip | Treasury, grain, unrest, army size |
| Autopilot (collapsed) | **AI runs economy, research and production** (on by default) and **AI runs everything** (watch only) |
| War fronts | One row per war: stance (**Defend** / **Attack**), share of the army committed (25/50/100%), **Ceasefire**, peace terms; bulk buttons and **Auto ceasefire** (`possession-fronts-card.ts`) |
| Selected nation card | Appears when a foreign nation is clicked (`possession-target-card.ts`) |
| Selected district card | Appears when a district is clicked (`possession-district-card.ts`) |
| Open ministries | Docks the old government drawer (policy, territory, food, treasury, research, factions) into the deck |

**Reading the map.** Each of your wars is drawn as a coloured thick border line with a label (`Enemy · Defend/Attack`); the same colour marks that enemy's row in the War fronts card.

**Why can't I do that?** Every blocked diplomacy button is disabled and a reason line below the buttons says what is missing with numbers (opinion needed vs. current, trust, influence cost vs. balance, truce days left, ultimatum conditions) and what to do about it (`getTreatyIssue`, `getImproveRelationsIssue`, `getUltimatumIssue`). Influence is shown in the stat strip; it is spent by missions (10), treaties (6–20), ultimatums (8) and territory proposals, and regenerates by 3 about every 100 days (cap 100). The territory tab of the ministries starts with a four-step "How does a territory exchange work?" guide.

**Deck cards for everything that used to need the ministries drawer.**

| Card | What it does |
| --- | --- |
| Waiting for your answer (`possession-inbox-card.ts`) | Enemy peace offers (a harsh one needs a second click), ultimatums aimed at you (concede / negotiate / reject), territory proposals (accept / decline) and your own pending proposals (withdraw) |
| Territory deal / Peace terms (`possession-deal-card.ts`, `src/sim/player-deal.ts`) | A basket of districts filled from the district card. At peace: **Propose exchange**, **Demand by ultimatum**, with the partner's likely answer. At war: **Propose these peace terms** (answered at once if acceptable; both lists empty means white peace). Blocked buttons list their reasons |
| Selected district card | Besides sending troops: **Advance the front here** (the front marches on that district, then returns to the AI), **Land troops here** (enemy ports; `launchLandingAt` picks the nearest own port that can sail), **Add to what I give / get** |

Only policy, food, treasury, research and factions still live in the ministries drawer.

Selected nation card: improve relations, trade pact, non-aggression pact, alliance, end an existing pact or alliance, ultimatum and declare war (both need a second click to confirm). While at war it offers **Propose peace** and **Peace terms…**. A war that is not allowed shows the reason (truce, treaty, protection).

Selected district card: send N troops to the district. The AI picks the nearest idle land units, and every unit without an order keeps following its AI commander (`commandMode: "assisted"`). **Cancel orders** hands the troops back.

## War fronts (`src/sim/player-fronts.ts`)

Each war is a front keyed by the enemy nation (`PlayerNation.fronts`). A front without settings is **Defend**: the AI commanders keep the troops, as before.

- **Attack**: every slow tick the sim finds the enemy district nearest to the idle troops that the player has not occupied yet and issues marching orders to it, up to `commitment × land units` for that front. Troops that arrive become idle again and receive the next district. Setting the front back to Defend recalls those orders.
- **Ceasefire** offers white peace to one enemy; **Ceasefire everywhere** and **Attack/Defend everywhere** act on all fronts.
- **Auto ceasefire** (`PlayerNation.autoCeasefire`): on Defend fronts the sim offers white peace every 10 slow ticks and accepts enemy offers that demand nothing from the player.

```mermaid
flowchart LR
  F[PlayerNation.fronts] --> U[updatePlayerFronts, slow tick]
  U -->|Attack| O[findFrontTarget -> issuePlayerLandOrder]
  U -->|Defend + autoCeasefire| C[offerPeace / acceptPeaceOffer]
```

## What the AI keeps doing

```mermaid
flowchart LR
  P[PlayerNation] -->|delegateEconomy| E[getManualEconomyId]
  P -->|automaticGovernment| G[getManualGovernmentId]
  E --> S1[production, research, treasury, industrial recovery and procurement]
  G --> S2[diplomacy, treaties, peace, factions, aid, territory deals]
```

`delegateEconomy` (default on when entering through the deck) makes `getManualEconomyId` return nothing, so the AI keeps running the economy even though the player decides diplomacy. `automaticGovernment` delegates both. The older `manual` command mode (per-unit and naval orders) remains in the simulation for tests but has no deck UI.

## Class overview

```mermaid
classDiagram
  class PossessionDeck { attachPossessionDeck() }
  class PossessionTargetCard { attachPossessionTargetCard() }
  class PossessionDistrictCard { attachPossessionDistrictCard() }
  class PlayerNation { nationId; delegateEconomy; automaticGovernment; commandMode }
  PossessionDeck --> PossessionTargetCard
  PossessionDeck --> PossessionDistrictCard
  PossessionDeck --> PlayerNation
```

All deck text is localized (`src/app/locales/possession-en.ts` / `possession-ja.ts`); nation and race names stay alphabetic.
