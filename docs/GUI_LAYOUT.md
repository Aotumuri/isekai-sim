# GUI Layout

The interface is arranged in fixed regions so panels never overlap.

| Region | Content | Source |
| --- | --- | --- |
| Top bar | World date, pause, speed − / +, world tension gauge (`src/sim/world-tension.ts`), Diplomacy & Research drawer button, help, panel hide toggle | `src/app/top-bar.ts` | 
| Left dock | Largest-nations ranking, power history chart with Land / People / Wealth tabs (appears after two samples, 30 days apart), ongoing wars, collapsible hall of records | `src/app/ranking-panel.ts`, `src/app/power-history-panel.ts`, `src/app/war-panel.ts`, `src/app/records-panel.ts` |
| Right top | Map mode buttons, display settings, legend | `src/app/map-controls.ts` |
| Right bottom | World chronicle | `src/app/chronicle-panel.ts` |
| Top bar extras | Cinema (`V`) and Timeline (`T`) buttons | `src/app/cinema-mode.ts`, `src/app/timeline-panel.ts` |
| Bottom centre | Cinema caption (above the headline banner; hidden while overlapping docks) | `src/app/cinema-mode.ts` |
| Left dock while possessing | Command deck replaces the left dock; the ministries drawer docks inside it | `src/app/possession-deck.ts` |
| Left drawer | Diplomacy & Research (one drawer at a time) | `src/app/society-panel.ts` |

Rules (`src/app/layout.ts`, `src/style.css`):

- Opening the drawer sets `body.drawer-open`. The left dock hides, so the drawer replaces it. Right docks (map controls, chronicle, banner) that would collide with the open drawer hide themselves (`yieldDocksToDrawer`) and return once there is room.
- Immersive mode (button or H key) hides everything except a faint toggle so the map can be viewed undisturbed.
- Keyboard hints live in the help popover (`?`) instead of a permanent overlay.
- On a narrow screen, when the left dock would run under the right docks, the left dock steps aside (`yieldDockToDocks`) and returns once there is room.
- The drawer's selected-nation header lists doctrine, ideology, influence, stockpiles, war support, fleet and, while the nation is at war, its campaign stance with the reason (for example "Strategy: Defending (the capital is in danger)"). The reason is the policy's own cause (`WarCampaign.basis`), not the structural trigger (a changed war set or opponent) that caused the plan to be re-adopted.
- The timeline is a modal overlay above every dock; see [Spectator views](SPECTATOR_VIEWS.md).
- Narrow screens shed top bar items in steps so every button stays reachable: below 1240 px the key hints and the age badge hide, below 960 px the tension gauge hides, below 720 px the speed buttons hide, and below 820 px buttons get tighter padding.
