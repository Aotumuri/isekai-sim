// Holds a periodic friendly tournament between nations whose winner earns the admiration of the others.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { buildWarAdjacency, isAtWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Years between two tournaments. */
export const GAMES_INTERVAL_YEARS = 8;

/** Fewest competing nations needed to hold the games. */
export const GAMES_MIN_ENTRANTS = 3;

/** Opinion every pair of entrants gains from attending together, and extra opinion the winner gains from each rival. */
export const GAMES_FELLOWSHIP = 2;
export const GAMES_ADMIRATION = 4;

/** Score points a nation earns per macro region it holds, so large nations are favoured without deciding the result. */
const REGION_POINTS = 4;

/**
 * Holds the games in every eighth year: random entrant scores with a mild size bonus decide the winner.
 *
 * @param world World to update.
 */
export function updateWorldGames(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world);
  if (year <= 0 || year % GAMES_INTERVAL_YEARS !== 0 || world.lastGamesYear === year) return;
  world.lastGamesYear = year;
  const entrants = world.nations.filter(isNationActive);
  if (entrants.length < GAMES_MIN_ENTRANTS) return;
  const scored = entrants.map((nation) => ({ nation,
    score: identityHash(`${world.worldSeed ?? 0}:games:${year}:${nation.id}`) % 100 + nation.macroRegionIds.length * REGION_POINTS }))
    .sort((a, b) => b.score - a.score || a.nation.id.localeCompare(b.nation.id));
  const winner = scored[0]!.nation;
  const host = entrants[identityHash(`${world.worldSeed ?? 0}:games-host:${year}`) % entrants.length]!;
  const wars = buildWarAdjacency(world.wars);
  for (let i = 0; i < entrants.length; i++) for (let j = i + 1; j < entrants.length; j++) {
    const a = entrants[i]!, b = entrants[j]!;
    if (isAtWar(a.id, b.id, wars)) continue;
    const relation = getRelation(world, a.id, b.id);
    const admiration = a.id === winner.id || b.id === winner.id ? GAMES_ADMIRATION : 0;
    relation.opinion = Math.min(100, relation.opinion + GAMES_FELLOWSHIP + admiration);
  }
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [winner.id, host.id],
    message: `World games: ${winner.id} won the Games hosted by ${host.id}.` });
}
