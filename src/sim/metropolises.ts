// Metropolises: the most populous district in the world is crowned the great city, and a change of crown makes the news.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getRegionalPopulations } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Population share by which a challenger must lead before it takes the crown from the reigning city. */
export const METROPOLIS_MARGIN = 1.1;

/**
 * Once a year finds the world's largest district and announces when it changes.
 *
 * @param world World to update.
 */
export function updateMetropolises(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.metropolisYear === year) return;
  world.metropolisYear = year;
  const populations = getRegionalPopulations(world), regions = getMesoById(world), owners = getOwnerByMesoId(world);
  let top: { id: string; size: number } | null = null;
  for (const [id, population] of [...populations].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (regions.get(id)?.type === "sea" || !owners.has(id)) continue;
    if (!top || population.size > top.size) top = { id, size: population.size };
  }
  if (!top) return;
  const reigning = world.metropolisId ? populations.get(world.metropolisId as never)?.size ?? 0 : 0;
  if (world.metropolisId === top.id || (world.metropolisId && top.size < reigning * METROPOLIS_MARGIN)) return;
  const first = !world.metropolisId;
  world.metropolisId = top.id;
  if (first) return;
  const ownerId = owners.get(top.id as never)!;
  recordEventMark(world, { kind: "freecity", fromId: top.id as never });
  recordSimulationEvent(world, { category: "politics", nationIds: [ownerId],
    message: `Metropolis: ${createPlaceName(world, top.id as never)} in ${getNationName(world, ownerId)} becomes the largest city in the world.` });
}
