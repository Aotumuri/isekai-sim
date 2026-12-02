# World Chronicle

The chronicle is an observation-only headline feed shown at the top right of the map. `src/sim/chronicle.ts` diffs the world each fast tick and records war declarations, war endings, fallen capitals, a new largest nation, alliances formed and ended, nations that lose all territory, and newly arisen nations. It never mutates simulation state, so determinism and benchmarks are unaffected. `src/app/chronicle-panel.ts` renders the latest 12 entries (200 are retained). Clicking a headline selects its nation on the map.
