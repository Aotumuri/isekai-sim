# World Chronicle

The chronicle is an observation-only headline feed shown at the bottom right of the map. `src/sim/chronicle.ts` diffs the world each fast tick and records war declarations, war endings, fallen capitals, a new largest nation, alliances formed and ended, governments entering or leaving exile, and notable political and diplomatic events (revolutions, independence, elections, unrest, puppet governments, peace treaties, ultimatums), nations that lose all territory, and newly arisen nations. It never mutates simulation state, so determinism and benchmarks are unaffected. `src/app/chronicle-panel.ts` renders the latest 12 entries (200 are retained). Clicking a headline selects its nation on the map, and the "Auto-follow headlines" checkbox selects the nation of each new headline automatically.

## Auto-pace

The "Auto-pace" checkbox adjusts the simulation speed for idle watching. A new headline drops the speed to 1x; every 120 quiet fast ticks (no headline) the speed rises one step, up to 16x. The policy is the pure function `chooseAutoPaceIndex` in `src/sim/auto-pace.ts`. It does nothing while the clock is paused and never changes simulation outcomes, only how fast they are shown.

## Per-nation history

The "Selected nation only" checkbox keeps only the headlines that involve the nation currently selected on the map (for wars and alliances, either party). Combine it with the ranking panel or a headline click to follow one nation's history. The filter is the pure function `filterChronicleByNation`.

## Toast banner

Major headlines (war declared, capital fallen, nation vanished or arisen, new largest nation, revolution, world war, hegemon, a completed great wonder) also appear as a short banner at the bottom center for six seconds. When several arrive at once, only the newest major one is shown.

## Sharing

The "Copy history" button copies every retained headline to the clipboard as plain text, one dated line each (`formatChronicleText`).

## Language

Panel labels follow the browser language (`src/app/i18n.ts`): Japanese for `ja*` tags, English otherwise. Headlines for wars, alliances, capitals, nations, exile, the largest nation, revolutions, ultimatums, puppet governments, peace treaties and domestic unrest are rendered from Japanese templates when the language is Japanese; other imported political event text (elections, independence of subjects) stays in English.

## Yearly digest

When an in-world year ends the chronicle adds one digest line: number of nations, ongoing wars and the largest nation with its land share. It gives idle watching a steady rhythm.

## Layout

The date/speed HUD and chronicle dates also follow the UI language ("第3年 12日目" in Japanese).

Clicking the panel title folds the controls and empty-state hint away. While no headline exists yet, the panel explains that news will appear. The ranking panel sits below the date and speed HUD at the top left so the two never overlap.

## Immersive mode and translation checks

The button at the top right (or the H key) hides every panel, control, and the date HUD so the map can be viewed undisturbed; the button stays faintly visible. `test/regression/translation-catalog.test.ts` fails when a UI message exists in only one language, when placeholders differ, or when a chronicle kind lacks a Japanese template. Nation names, ancestries and similar proper nouns stay in the Latin alphabet by design.

## Localization of event text

Headlines recorded by the chronicle use templates in `src/app/i18n.ts`. Free-text simulation events (history tab and imported chronicle entries) are English strings produced by the simulation. `src/app/event-translation.ts` translates them for display with ordered regular-expression rules; unmatched messages stay in English. `test/regression/event-translation.test.ts` checks that every rule matches and translates its own sample message.

## Eras

When one nation stays the largest for 365 consecutive days, the chronicle announces "The Age of X has begun" (kind `era-began`, also shown as a banner). A new era is announced only when a different nation later holds the lead for a full year.

## Rivalries

When the same two nations go to war a second time (or more), the chronicle adds a `rivalry` headline stating how many wars they have fought.

## Technology leader

When a nation's total research levels strictly exceed the incumbent leader's (and reach at least 6), the chronicle adds a `tech-leader` headline. Ties keep the incumbent.

## Chime

The optional "Chime on major headlines" checkbox (off by default) plays a short Web Audio chime for each banner-worthy headline: a lower tone for wars, fallen capitals and vanished nations, a brighter one otherwise (`src/app/chime.ts`).

When a nation vanishes after existing for a full year or more, its headline states how many years it lasted. Japanese templates may define a variant per name count (`kind:count`), used when the entry records that many names.

## Camera follow

With "Auto-follow headlines" on, the camera also glides to the nation of each new headline (`src/render/view/camera-focus.ts`): the nation's districts are fitted in the visible map area beside the left dock, with the zoom clamped to the allowed range.

## Remembered settings

The four chronicle checkboxes (auto-follow, auto-pace, selected nation only, chime) are saved in `localStorage` (`src/app/ui-preferences.ts`) and restored on the next visit.

When a war ends, the headline names the side whose land grew the most during the war and by how many regions (`war-ended` with four names); otherwise it only reports the end.

## Research pacts

Friendly nations that both run research programs sign a `research` treaty (five years, 10 influence, opinion ≥ 25). Each active pact raises the nation's science output by 20%, up to three partners.

Signing a pact adds a `research-pact` headline to the chronicle.

## Royal marriages

Two monarchies with opinion of at least 30 can sign a `dynastic` treaty (eight years, 15 influence). While it lasts, the pair's tension falls an extra point per cycle and the chronicle adds a `royal-marriage` headline. Democracies never sign one.

## Research milestones

Each time the leading national research total passes a multiple of ten levels, the chronicle adds a `research-milestone` headline naming the nation and the level.

## Research world firsts

The first nation to reach each third level (3, 6, 9, ...) of any research branch gets a `research-first` headline naming the nation, branch and level. Rivals who merely match the record do not repeat it.

## Technological edge in war

Once per war, when one side's total research level leads the other's by at least 10, the chronicle adds a `tech-edge` headline naming the advantaged nation and its enemy.

## War causes

A `war-declared` headline adds the recorded cause of the war when it is not a plain declaration: a diplomatic crisis, a defensive alliance, a faction obligation, an ally's request, a subject uprising or a bid to win back land lost in an earlier peace (`revanche`). The cause key travels as the third name of the entry and is localized when the headline is rendered.

## Peace spoils

When a negotiated peace transfers districts, a `spoils` headline names the taker and the loser. The English text also states how many districts changed hands.

## World war

When at least three wars involve at least five nations at once, a `world-war` headline announces it. It re-arms once no more than two nations are fighting. When the fighting subsides, a `world-war-ended` headline records how many years it lasted and the most nations at war at its height.

## Hegemon

When one nation first holds at least 30% of all active land (with four or more nations alive), a `hegemon` headline names it. The headline repeats only after another nation, or the same one after losing the status, takes the position.

## Technological ages

The world's age (dawn, early arms, industrial, mechanized, modern) follows the leading national research total, with thresholds 0, 6, 15, 30 and 55 (`src/sim/tech-era.ts`). The top bar shows the current age, and each new age adds a `tech-era` headline once.

The map also gets a faint edge vignette tinted by the current age (`body[data-tech-era]`, a non-interactive overlay under every panel). It can be turned off with "Age tint" in the map display settings.
## Commander temperament

When a theater commander breaks off an offensive because the surviving force fell below its break-off ratio, the chronicle adds a `commander-cautious` (deliberate temperament) or `commander-bold` (prompt temperament) headline. Each nation gets at most one such headline per 180 days.

Research pact headlines are throttled: a pact is skipped in the feed when either nation already had one in the last 730 days (`PACT_HEADLINE_COOLDOWN_DAYS`).

## Cold war

When the two largest factions (at least two members each) hold an average opinion of -15 or lower toward each other, the chronicle announces a `cold-war` headline (also a banner); when it rises to +10 or higher, a `cold-war-ended` headline follows (`observeColdWar`).

## Reading the feed

The panel ranks headline kinds into three tiers (`src/app/chronicle-tiers.ts`): tier 3 is the banner-worthy set (`MAJOR_KINDS`, bold with a gold edge), tier 1 is routine background news such as weather, research pacts, successions and governorate bookkeeping (dimmed), and everything else is tier 2. The **Major events only** checkbox (remembered between visits) hides all but tier 3. Repetitive headlines of the same kind in the same in-world year (`MERGEABLE_KINDS` in `src/sim/chronicle-merge.ts`, e.g. droughts, bumper harvests, land sightings) fold into the newest row with a "(+N more)" suffix, so a burst does not bury the big moments. The feed looks at the latest 80 headlines and shows 12 rows.

The rarely used controls (auto-follow, auto-pace, chime and copy history) sit in a folded **More options** section so the panel leaves more of the map visible; **Selected nation only** and **Major events only** stay on top.

## Epitaphs, century recaps and ruins

- When a nation vanishes, an `epitaph` entry sums up its life (years, peak regions, rulers, last ruler), followed by the usual `nation-fell` entry.
- Every tenth year a minor `decade` recap does the same count; every hundredth year a `century` entry (shown as a banner) counts the wars, fallen capitals, vanished and risen nations since the last recap.
- A vanished nation's old capital keeps a **ruin** (`src/sim/ruins.ts`) drawn as three broken pillars that fade over 40 years.

## Epidemic tint, refugee arrows and prophecies

- Epidemics (natural or sent by a god) tint every district of the stricken nation green for 240 days (`src/sim/outbreaks.ts`).
- After each migration round the 12 strongest cross-border refugee flows are drawn as yellow arrows for 100 days.
- Once a year, with political turbulence on, seers may foretell a nation's **rise** or **ruin** (8% per year, at most 3 alive, `src/sim/prophecies.ts`). Eight years later it is judged: a rise needs 25% more land, a ruin needs 25% less land or a fallen capital. Both outcomes are chronicled as `prophecy` entries.

## Highlight reel, decade swings, anniversaries and population milestones

- `chronicle.highlights` keeps the 60 most memorable entries (`HIGHLIGHT_KINDS`) beyond the rolling 200-entry window. The **Highlights** panel in the left column lists the latest 12; clicking one jumps to its nation.
- At each decade mark a nation that doubled its land (8+ regions) gets `meteoric-rise`, and one that lost half gets `great-decline`.
- Every 50 years since its founding a nation gets a `nation-anniversary`; the world's growth beyond its early population is announced in 50% steps as `world-population`.

## Remembered wars

A war that lasts at least two years earns a name when it ends (`src/sim/war-names.ts`: an adjective plus a noun chosen by the war's cause, e.g. "the Pale Succession War") and a `war-remembered` entry, which also joins the highlight reel.
