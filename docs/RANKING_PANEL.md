# Largest Nations Panel

An observation-only panel at the top left of the map lists the five largest active nations by controlled macro regions, drawn as bars in each nation's map color. `src/sim/land-ranking.ts` computes the ranking and `src/app/ranking-panel.ts` renders it, refreshing every five fast ticks. Clicking a row selects that nation on the map. The panel never mutates simulation state. Hovering a row shows the nation's form of government and ruler. A row ends with one ★ per completed great wonder (up to six).

## Ongoing wars panel

`src/app/war-panel.ts` lists up to four ongoing wars below the ranking (`getWarList` in `src/sim/war-list.ts`, longest-running first, test wars excluded). Each row shows the aggressor, the defender, and the war's duration in days; clicking a row selects the aggressor, hovering shows why the war began when a cause is recorded, and each row ends with `+A/−D`, the districts each side occupies. Both panels live in one `.left-column` container so they never overlap.

## Rankings tab

The diplomacy and research drawer (top bar "Diplomacy & Research", key `I`) has a **Rankings** tab with one compact leaderboard per category: technology (total research level), territory, population, military power, treasury, great wonders, oldest dynasty, and faith spread (districts per religion). Each card shows the top five with bars in the nation's map color; clicking a nation focuses it on the map. `src/sim/nation-rankings.ts` computes the boards (`getNationRankings`) and `src/app/ranking-tab.ts` renders them, refreshing every five fast ticks. The tab is read-only and never mutates the simulation.
