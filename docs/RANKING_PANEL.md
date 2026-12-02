# Largest Nations Panel

An observation-only panel at the top left of the map lists the five largest active nations by controlled macro regions, drawn as bars in each nation's map color. `src/sim/land-ranking.ts` computes the ranking and `src/app/ranking-panel.ts` renders it, refreshing every five fast ticks. Clicking a row selects that nation on the map. The panel never mutates simulation state.
