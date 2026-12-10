// Shipwrecks: storms sink trading ships off ports that have no lighthouse, costing their owner a little cash.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) a given dark port loses a ship, and the cash lost. */
export const SHIPWRECK_PERCENT = 2;
export const SHIPWRECK_LOSS = 20;

/** Most wrecks one year may bring, so a seaside world is not flooded with news. */
export const MAX_WRECKS_PER_YEAR = 1;

/**
 * Once a year may sink a ship off a port that has no lighthouse.
 *
 * @param world World to update.
 */
export function updateShipwrecks(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.shipwreckYear === year) return;
  world.shipwreckYear = year;
  const regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0, lights = world.lighthouses ?? [];
  let wrecks = 0;
  for (const [id, ownerId] of [...owners].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (wrecks >= MAX_WRECKS_PER_YEAR) break;
    if (regions.get(id)?.building !== "port" || lights.includes(id)) continue;
    const nation = world.nations.find((item) => item.id === ownerId);
    if (!nation || !isNationActive(nation) || !nation.treasury || identityHash(`${seed}:wreck:${id}:${year}`) % 100 >= SHIPWRECK_PERCENT) continue;
    nation.treasury.balance = Math.max(0, nation.treasury.balance - SHIPWRECK_LOSS);
    wrecks += 1;
    world.shipwreckCount = (world.shipwreckCount ?? 0) + 1;
    recordEventMark(world, { kind: "flood", fromId: id });
    recordSimulationEvent(world, { category: "trade", nationIds: [ownerId],
      message: `Shipwreck: a storm sinks trading ships off ${createPlaceName(world, id)}, costing ${getNationName(world, ownerId)} ${SHIPWRECK_LOSS}.` });
  }
}
