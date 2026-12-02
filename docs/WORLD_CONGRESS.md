# World congress

[日本語](WORLD_CONGRESS.ja.md)

While diplomacy is enabled, the world sometimes convenes a congress (`updateWorldCongress`, `src/sim/world-congress.ts`). Each in-world year there is an 8% chance, and at least six years separate two congresses. The five largest independent nations attend (subjects do not); pairs that are at war are left out of the outcome.

The average opinion between the remaining pairs decides how it ends (`judgeCongress`):

- **Concord** (average 30 or more): every pair gains 8 opinion, 5 trust, loses 15 tension and signs a five-year non-aggression treaty.
- **Compromise** (above 0): every pair gains 4 opinion.
- **Deadlock** (0 or less): every pair loses 6 opinion and gains 10 tension.

The chronicle records a `world-congress` headline named after the host (the largest attendee), also shown as a banner.

## World games

Every eighth year `updateWorldGames` (`src/sim/world-games.ts`) holds a friendly tournament among all active nations (at least three). Each nation scores a seeded random roll plus 4 points per macro region, so large nations are favoured but upsets happen. Every pair of entrants not at war gains 2 opinion, and the winner gains 4 more from each rival. A `world-games` headline names the winner and a randomly chosen host.

## Envoy incidents

In about a third of years (with political turbulence on) `updateEnvoyIncidents` (`src/sim/envoy-incidents.ts`) picks two neighboring nations not at war or in crisis. Half the time the envoy's blunder is apologised for (`envoy-apology`, opinion +3); otherwise the envoy is expelled (`envoy-scandal`, opinion -8, tension +8, grievance +5).
