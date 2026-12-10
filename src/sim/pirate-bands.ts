// Pirate bands: corsairs settle off a busy port, plundering its owner every year until the owner pays to crush them or they sail away.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** A band of corsairs lurking off one port. */
export interface PirateBand {
  portId: MesoRegionId;
  sinceYear: number;
}

/** Yearly chance (percent) that a nation with 2+ unlit ports draws pirates, and the most bands in the world. */
export const PIRATE_PERCENT = 4;
export const MAX_PIRATE_BANDS = 3;

/** Cash plundered each year, cost of crushing a band, treasury needed to try, yearly chance (percent) of trying, and the years after which a band sails away. */
export const PIRATE_PLUNDER = 10;
export const PIRATE_CRUSH_COST = 30;
export const PIRATE_CRUSH_MIN_BALANCE = 60;
export const PIRATE_CRUSH_PERCENT = 25;
export const PIRATE_MAX_YEARS = 8;

/**
 * Once a year lets pirate bands plunder their ports, be crushed or fade, and lets new bands appear off unlit ports.
 *
 * @param world World to update.
 */
export function updatePirateBands(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.pirateYear === year) return;
  world.pirateYear = year;
  const bands = world.pirateBands ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  for (const band of [...bands]) {
    const owner = world.nations.find((nation) => nation.id === owners.get(band.portId));
    const lit = (world.lighthouses ?? []).includes(band.portId);
    if (!owner || !isNationActive(owner) || regions.get(band.portId)?.building !== "port" || lit || year - band.sinceYear >= PIRATE_MAX_YEARS) {
      bands.splice(bands.indexOf(band), 1);
      continue;
    }
    if (owner.treasury && owner.treasury.balance >= PIRATE_CRUSH_MIN_BALANCE && identityHash(`${seed}:pirate-crush:${band.portId}:${year}`) % 100 < PIRATE_CRUSH_PERCENT) {
      owner.treasury.balance -= PIRATE_CRUSH_COST;
      bands.splice(bands.indexOf(band), 1);
      world.pirateCrushCount = (world.pirateCrushCount ?? 0) + 1;
      recordSimulationEvent(world, { category: "military", nationIds: [owner.id],
        message: `Pirates crushed: ${getNationName(world, owner.id)} burns the corsair fleet off ${createPlaceName(world, band.portId)}.` });
      continue;
    }
    if (owner.treasury) owner.treasury.balance = Math.max(0, owner.treasury.balance - PIRATE_PLUNDER);
  }
  if (bands.length >= MAX_PIRATE_BANDS) return;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || identityHash(`${seed}:pirates:${nation.id}:${year}`) % 100 >= PIRATE_PERCENT) continue;
    const ports = [...owners].filter(([id, owner]) => owner === nation.id && regions.get(id)?.building === "port" && !(world.lighthouses ?? []).includes(id) && !bands.some((band) => band.portId === id)).map(([id]) => id).sort();
    if (ports.length < 2) continue;
    const portId = ports[identityHash(`${seed}:pirate-port:${nation.id}:${year}`) % ports.length]!;
    bands.push({ portId, sinceYear: year });
    world.pirateCount = (world.pirateCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
      message: `Pirates: corsairs gather off ${createPlaceName(world, portId)} and prey on ${getNationName(world, nation.id)}'s ships.` });
    if (bands.length >= MAX_PIRATE_BANDS) break;
  }
}
