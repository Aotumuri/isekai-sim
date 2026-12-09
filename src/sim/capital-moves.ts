// A nation whose capital sits on an exposed frontier sometimes moves its seat of government to a safer inland city, and the map follows.
import { recordEventMark } from "./outbreaks";
import { recordOldCapital } from "./ruins";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { MesoRegion, MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that an exposed capital moves, foreign-facing neighbours that make a capital exposed, and the exposure gap a new site must beat. */
export const CAPITAL_MOVE_PERCENT = 5;
export const EXPOSED_NEIGHBOURS = 2;
export const REQUIRED_EXPOSURE_GAP = 2;

/** Districts a nation must hold before it can afford a new capital. */
export const MIN_DISTRICTS_FOR_MOVE = 6;

function getExposure(meso: MesoRegion, nationId: NationId, mesoById: Map<MesoRegionId, MesoRegion>, owners: Map<MesoRegionId, NationId>): number {
  return meso.neighbors.filter(({ id }) => mesoById.get(id)?.type !== "sea" && owners.get(id) !== nationId).length;
}

/**
 * Once a year lets nations with a frontier capital move it to a safer city of their own.
 *
 * @param world World to update.
 */
export function updateCapitalMoves(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.capitalMoveYear === year) return;
  world.capitalMoveYear = year;
  const seed = world.worldSeed ?? 0;
  const mesoById = getMesoById(world), owners = getOwnerByMesoId(world);
  const held = new Map<NationId, MesoRegionId[]>();
  for (const [id, owner] of owners) held.set(owner, [...(held.get(owner) ?? []), id]);
  for (const nation of world.nations) {
    const ids = held.get(nation.id);
    if (!isNationActive(nation) || !ids || ids.length < MIN_DISTRICTS_FOR_MOVE) continue;
    const capital = mesoById.get(nation.capitalMesoId);
    if (!capital || owners.get(capital.id) !== nation.id || world.occupation.mesoById.has(capital.id)) continue;
    const exposure = getExposure(capital, nation.id, mesoById, owners);
    if (exposure < EXPOSED_NEIGHBOURS || identityHash(`${seed}:capital-move:${nation.id}:${year}`) % 100 >= CAPITAL_MOVE_PERCENT) continue;
    const centre = ids.reduce((sum, id) => ({ x: sum.x + mesoById.get(id)!.center.x / ids.length, y: sum.y + mesoById.get(id)!.center.y / ids.length }), { x: 0, y: 0 });
    let best: MesoRegion | undefined, bestExposure = Infinity, bestDistance = Infinity;
    for (const id of [...ids].sort()) {
      const meso = mesoById.get(id)!;
      if (meso.id === capital.id || meso.building !== "city" || world.occupation.mesoById.has(id)) continue;
      const candidateExposure = getExposure(meso, nation.id, mesoById, owners);
      const distance = Math.hypot(meso.center.x - centre.x, meso.center.y - centre.y);
      if (candidateExposure < bestExposure || (candidateExposure === bestExposure && distance < bestDistance)) { best = meso; bestExposure = candidateExposure; bestDistance = distance; }
    }
    if (!best || exposure - bestExposure < REQUIRED_EXPOSURE_GAP) continue;
    recordOldCapital(world, capital.id, nation.id);
    recordEventMark(world, { kind: "move", fromId: capital.id, toId: best.id });
    capital.building = "city";
    best.building = "capital";
    nation.capitalMesoId = best.id;
    world.buildingVersion += 1;
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Capital moved: ${getNationName(world, nation.id)} shifts its seat of government from the frontier to ${createPlaceName(world, best.id)}.` });
  }
}
