# Spectator views

Presentation features for watching the world without touching it. None of them changes the simulation.

| Feature | Keys / UI | Source |
| --- | --- | --- |
| Front-line animation | Display settings → "Front-line animation" | `src/render/front-links.ts`, `src/render/draw/front-pulse.ts` |
| Unit display and legend | Display settings → "Units": All (animated, default) / Calm (small, faint, no movement animation) / Hidden. A "What are the marks on the map?" legend under the map legend (closed by default and remembered) holds four collapsible sections: units, map symbols (cities, ports, unclaimed lands, colonies and puppet states, expeditions, sea battles, pirates, trade hubs), history overlays (famous battles, arms races, alliance lines, trade routes, former capitals, lost lands, restless capitals) and event marks (fires, raids, plagues, capital moves, treaties, free cities). | `src/app/unit-display.ts`, `src/render/draw/units.ts` |
| Cinematic camera | Top bar "Cinema" button, `V` | `src/app/cinema-mode.ts`, `src/render/cinema-shots.ts`, `src/render/view/camera-focus.ts` |
| Timeline and timelapse | Top bar "Timeline" button, `T` | `src/app/timeline-panel.ts`, `src/sim/territory-history.ts`, `src/render/territory-map-renderer.ts` |

## Front-line animation

`listFrontLinks` finds every pair of neighbouring districts held by nations at war (occupation counts as holding) and orients it from the aggressor to the defender. `createFrontPulse` draws a glowing link, dots in the attacker's colour streaming forward and a thinner counter-stream of dots in the defender's colour streaming back (it thins as the attacker wins but never vanishes), side by side along it, and a pulsing ring at each contact on the `FrontPulse` layer. Each link carries a `momentum` from -1 to 1 (districts the aggressor holds of the defender minus the reverse, smoothed), and the glow and rings are tinted blue when the attacker is losing ground, amber when even and red when winning. The list is cached until territory, occupation or the war list changes; at most 260 links are animated per frame.

## Cinematic camera

While on, the camera tours the world by itself. A shot lasts about 15 seconds: a 3.2 s glide, then a slow push-in. The tour cycles between the busiest stretch of the front, a capital next to an enemy district, the strongest marching army and fleet, the largest nation, spotlights on the other large nations (so peacetime stays varied) and the whole world, skipping places shown recently. A major headline (the same kinds as the banner) interrupts after the current shot has run 5 seconds and frames the nations involved. Shots alternate between a slow push-in and a slow pull-out, and a hairline under the caption runs down the time left in the shot. Spotlight and giant shots add a second caption line with the nation's share of the world's land and its rank. `N` skips to the next shot. When the idle show starts it also hides the panels (switchable in the display settings) and the next input brings them back. A caption at the bottom centre names the shot (front captions say who presses and who holds, from the front's momentum); the headline banner is hidden meanwhile because the caption replaces it. Dragging or zooming the map by hand pauses the tour for 25 seconds. The setting is remembered. With "Start the cinema camera when idle" (display settings, on by default) the tour also starts by itself after 90 seconds without a click, wheel turn or key press, and stops at the next input.

```mermaid
flowchart LR
  Chronicle -->|major headline| CinemaMode
  Front[listFrontLinks] --> Shots[chooseTourShot]
  Shots --> CinemaMode
  CinemaMode -->|createCameraMover| Camera
  CinemaMode --> Caption
```

While the camera runs, era changes, world wars, fallen nations and hegemons also get a full title card (5.5 s, hiding the caption meanwhile). Both the cards and the slowdown can be switched off in the display settings. The year-end recap gets a card every 10 years. While a card is up the simulation drops to at most speed index 2 and the viewer's speed returns afterwards unless it was changed meanwhile.

## Capture pings

When districts change owner, a small ring in the new owner's colour pings at each (up to 12 per change) using the same effect layer as the capital shockwave, so land changing hands is visible while watching.

## Timeline and timelapse

`recordTerritoryHistory` stores the owner of every district every 180 days (and immediately on era changes, falls, rises, world wars and hegemons), keeping at most 360 snapshots by thinning the older half. The overlay paints any snapshot onto a canvas (`createTerritoryMapRenderer` maps each pixel to its district once, then recolours in one pass), with a slider, play/pause, 1×/2×/4× replay speed, "Latest", a list of the largest powers at that time and a clickable list of turning points. A stacked share chart of the seven largest powers sits under the map (click or drag to seek). "Save image" downloads the stamped picture, which doubles as a per-era world map snapshot. The overlay is modal: click outside or press `Esc` to close; `Space` plays or pauses and the arrow keys step through snapshots.

## Layout rules

- The caption yields to the right docks and the left column (`yieldDockToDocks`).
- The timeline is a modal overlay above every dock, so nothing overlaps it.
- Immersive mode (`H`) hides the docks and top bar buttons but keeps the caption and the `V` and `T` keys.

## Capital fall shockwave

When the chronicle reports `capital-fell`, expanding red rings play over that nation's capital for about 4 seconds (`src/render/draw/capital-fall-effect.ts`), so the event is visible even when the map is zoomed out.

Extras in the overlay: "Compare" shows a split view of the chosen moment (left of the divider) against the latest world (right), with the divider following the pointer; a red strip along the bottom of the share chart marks stretches with three or more wars at once (each snapshot stores its war count); turning points of the last few snapshots appear as a subtitle over the map; clicking a nation in the legend dims every other nation (click again to clear); a strip of small pictures shows the world at the dawn of each recent age (click to jump); and the cinematic camera holds still while the overlay is open.

## Which moments count

`src/app/spectator-kinds.ts` lists the headline kinds: the cinematic camera interrupts for the banner kinds plus holy wars, holy cities taken, schisms, eruptions, earthquakes, comets, epidemics, locusts, golden ages, great people, hub captures, blockades, colonial self-rule and independence, naval supremacy, governorate independence, federation secession or dissolution; the timeline lists the major ones as turning points (also ticked on the share chart) and takes an extra territory snapshot for map-changing ones such as colonial independence and federations.

The area outside the map is filled with a sea-matching colour (`VOID_COLOR`), so the camera can drift past the world edge without showing black.

## Seasons

The top bar shows the season of the in-world year (spring, summer, autumn, winter; a quarter of the year each, `src/sim/seasons.ts`) and a faint seasonal wash tints the whole map. The wash shares the **Era tint** switch in Display settings and is purely visual.
