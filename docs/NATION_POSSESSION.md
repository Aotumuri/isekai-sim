# Nation possession (command deck)

Possession lets a person rule one nation inside the running world. Fully idle observation stays the default; possession starts only when **Take control** is pressed on a selected nation.

## Design goals

- One panel, few decisions. Everything that can be automated is left to the AI by default.
- The map is the controller: clicking a nation or a district decides what the panel offers.
- Government (policy, food, treasury, army, research, factions) is a set of folding cards in the deck itself; there is no separate drawer while possessing.

## The command deck (`src/app/possession-deck.ts`)

| Section | Purpose |
| --- | --- |
| Header | Nation, province count, war count, **Return to observer mode** |
| Stat strip | Treasury, grain, unrest, army size |
| Autopilot (collapsed) | **AI runs economy, research and production** (on by default) and **AI runs everything** (watch only) |
| War fronts | One row per war: stance (**Defend** / **Attack**), share of the army committed (25/50/100%), **Ceasefire**, peace terms; bulk buttons and **Auto ceasefire** (`possession-fronts-card.ts`) |
| Selected nation card | Appears when a foreign nation is clicked (`possession-target-card.ts`) |
| Selected district card | Appears when a district is clicked (`possession-district-card.ts`) |
| Government | Folding cards for policy, food, treasury, army, research and factions (see below) |

**Reading the map.** Each of your wars is drawn as a coloured thick border line with a label (`Enemy · Defend/Attack`); the same colour marks that enemy's row in the War fronts card.

**Why can't I do that?** Every blocked diplomacy button is disabled and a reason line below the buttons says what is missing with numbers (opinion needed vs. current, trust, influence cost vs. balance, truce days left, ultimatum conditions) and what to do about it (`getTreatyIssue`, `getImproveRelationsIssue`, `getUltimatumIssue`). Influence is shown in the stat strip; it is spent by missions (10), treaties (6–20), ultimatums (8) and territory proposals, and regenerates by 3 about every 100 days (cap 100). The territory tab of the ministries starts with a four-step "How does a territory exchange work?" guide.

**Deck cards for everything that used to need the ministries drawer.**

| Card | What it does |
| --- | --- |
| Waiting for your answer (`possession-inbox-card.ts`) | Enemy peace offers (a harsh one needs a second click), ultimatums aimed at you (concede / negotiate / reject), territory proposals (accept / decline) and your own pending proposals (withdraw) |
| Territory deal / Peace terms (`possession-deal-card.ts`, `src/sim/player-deal.ts`) | A basket of districts filled from the district card. At peace: **Propose exchange**, **Demand by ultimatum**, with the partner's likely answer. At war: **Propose these peace terms** (answered at once if acceptable; both lists empty means white peace). Blocked buttons list their reasons |
| Selected district card | Besides sending troops: **Land troops here** (enemy ports; `launchLandingAt` picks the nearest own port that can sail), **Add to what I give / get** |

| Map orders (`possession-orders-card.ts`, `src/sim/player-lines.ts`) | **Draw front line**: drag along your border (works in peacetime, so troops can be lined up before any war) or into enemy land you are at war with. The painted districts become a numbered line drawn on the map; each station gets an even share of the line's troops (10/25/50/100% of the army, changeable per line, removable with ✕). Stations on enemy land are pushed into and held; they stop being standable at peace. **Paint landing area**: drag over the coast; every enemy port inside gets a landing, and a coast without a port gets a beach landing. Below the lines, **Landings** lists each plan with its stage (building transports, waiting for escorts or troops, gathering, at sea, ashore, beaten back, called off), ships and troops gathered against those needed, and a ✕ to call it off (`src/sim/player-landings.ts`). A landing that cannot be planned says why (not an enemy, not coastal, no port to sail from, no sea route, already planned). The camera does not pan while a tool is active; Esc stops |
| Government (`possession-government-card.ts`) | Folding cards that reuse the ministry controls for the possessed nation: policy and religion, food and trade, treasury and taxes, army and mobilization, research priorities, factions and ideology. The old "Open ministries" drawer is no longer used while possessing |

Selected nation card: improve relations, trade pact, non-aggression pact, alliance, end an existing pact or alliance, ultimatum and declare war (both need a second click to confirm). While at war it offers **Propose peace** and **Peace terms…**. A war that is not allowed shows the reason (truce, treaty, protection).

Selected district card: send N troops to the district. The AI picks the nearest idle land units, and every unit without an order keeps following its AI commander (`commandMode: "assisted"`). **Cancel orders** hands the troops back.

## War fronts (`src/sim/player-fronts.ts`)

Each war is a front keyed by the enemy nation (`PlayerNation.fronts`). A front without settings is **Defend**: the AI commanders keep the troops, as before.

- **Attack** runs as concentrated thrusts (`src/sim/player-offensive.ts`). The sim picks one enemy district bordering the player's lines: valuable (capital, city, port), already half surrounded, and lightly held. Up to `commitment × land units` gather in the player's district beside it; once 70% have arrived, or after 30 days, they all strike together. When it falls, the next thrust starts from there. The card shows the focus district, the strength ratio of the committed troops against the enemy at and around it (counting the research gap), and whether the thrust is gathering or attacking. Setting the front back to Defend recalls those orders.
- Each row also shows the war's state (`src/sim/player-war-summary.ts`): districts held and lost, their change over the last 10 slow ticks, manpower lost by each side, and each side's progress toward surrender.
- **Ceasefire** offers white peace to one enemy; **Ceasefire everywhere** and **Attack/Defend everywhere** act on all fronts.
- **Auto ceasefire** (`PlayerNation.autoCeasefire`): on Defend fronts the sim offers white peace every 10 slow ticks and accepts enemy offers that demand nothing from the player.

```mermaid
flowchart LR
  F[PlayerNation.fronts] --> U[updatePlayerFronts, slow tick]
  U -->|Attack| T[chooseThrustTarget -> gather at staging -> strike target]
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
