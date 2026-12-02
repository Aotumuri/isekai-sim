# GUI Layout

The interface is arranged in fixed regions so panels never overlap.

| Region | Content | Source |
| --- | --- | --- |
| Top bar | World date, pause, speed − / +, world tension gauge (`src/sim/world-tension.ts`), Diplomacy & Research drawer button, help, panel hide toggle | `src/app/top-bar.ts` | 
| Left dock | Largest-nations ranking, power history chart (appears after two samples, 30 days apart), ongoing wars, collapsible hall of records | `src/app/ranking-panel.ts`, `src/app/power-history-panel.ts`, `src/app/war-panel.ts`, `src/app/records-panel.ts` |
| Right top | Map mode buttons, display settings, legend | `src/app/map-controls.ts` |
| Right bottom | World chronicle | `src/app/chronicle-panel.ts` |
| Right edge | Nation sidebar (canvas); DOM docks shift left via `--ui-right` | `src/render/nation-info-bar.ts` |
| Left drawer | Diplomacy & Research (one drawer at a time) | `src/app/society-panel.ts` |

Rules (`src/app/layout.ts`, `src/style.css`):

- Opening the drawer sets `body.drawer-open`. The left dock hides, so the drawer replaces it. Right docks (map controls, chronicle, banner) that would collide with the open drawer or the sidebar hide themselves (`yieldDocksToDrawer`) and return once there is room.
- Immersive mode (button or H key) hides everything except a faint toggle so the map can be viewed undisturbed.
- Keyboard hints live in the help popover (`?`) instead of a permanent overlay.
- When the nation sidebar pushes the right docks leftwards on a narrow screen and they would overlap the left dock, the left dock steps aside instead (`yieldDockToDocks`) and returns once there is room. While the sidebar is open the top bar drops its tension gauge and key hints (`.ui-sidebar-open`) so its buttons never wrap.
- The sidebar's overview lists the nation's doctrine and ideology first.
