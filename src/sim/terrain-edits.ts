// Reshapes the land/sea map at runtime: raising sea districts into unclaimed land and drowning land districts.
import { recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** Elevation a freshly raised district is given when no land neighbor can lend one. */
export const RAISED_ELEVATION = 0.2;

function refreshAfterTerrainChange(world: WorldState): void {
  world.macroRegions = world.macroRegions.filter((macro) => macro.mesoRegionIds.length > 0);
  for (const nation of world.nations) nation.macroRegionIds = world.macroRegions.filter((macro) => macro.nationId === nation.id).map((macro) => macro.id);
  world.mapVersion++;
  world.territoryVersion++;
  world.buildingVersion++;
  world.terrainVersion = (world.terrainVersion ?? 0) + 1;
  world.populationRevision = (world.populationRevision ?? 0) + 1;
}

/**
 * Turns a sea district into unclaimed land.
 *
 * @param world World to change.
 * @param districtId Sea district to raise.
 * @returns True when the district became land.
 */
export function raiseDistrict(world: WorldState, districtId: MesoRegionId): boolean {
  const meso = world.mesoRegions.find((region) => region.id === districtId);
  if (!meso || meso.type !== "sea") return false;
  const micros = new Set(meso.microRegionIds);
  const landNeighbors = world.microRegions.filter((micro) => !micro.isSea && !micro.isRiver && micro.neighbors.some((id) => micros.has(id)));
  const elevation = landNeighbors.length ? Math.min(...landNeighbors.map((micro) => micro.elevation)) : RAISED_ELEVATION;
  meso.type = "land";
  for (const micro of world.microRegions) {
    if (!micros.has(micro.id)) continue;
    micro.isSea = false;
    micro.isRiver = false;
    micro.elevation = elevation;
    delete micro.seaRidge;
  }
  refreshAfterTerrainChange(world);
  return true;
}

/**
 * Drowns a land district: it leaves its nation, loses its people and buildings, and becomes sea.
 *
 * @param world World to change.
 * @param districtId Land district to sink; a capital cannot be sunk, nor a nation's last district.
 * @returns True when the district became sea.
 */
export function sinkDistrict(world: WorldState, districtId: MesoRegionId): boolean {
  const meso = world.mesoRegions.find((region) => region.id === districtId);
  if (!meso || meso.type === "sea") return false;
  const ownerId = getOwnerByMesoId(world).get(districtId);
  const owner = world.nations.find((nation) => nation.id === ownerId);
  if (owner && (owner.capitalMesoId === districtId || world.macroRegions.filter((macro) => macro.nationId === owner.id)
    .reduce((count, macro) => count + macro.mesoRegionIds.length, 0) <= 1)) return false;
  for (const macro of world.macroRegions) macro.mesoRegionIds = macro.mesoRegionIds.filter((id) => id !== districtId);
  meso.type = "sea";
  meso.building = null;
  meso.resource = null;
  const micros = new Set(meso.microRegionIds);
  for (const micro of world.microRegions) {
    if (!micros.has(micro.id)) continue;
    micro.isSea = true;
    micro.isRiver = false;
  }
  world.regionalPopulations?.delete(districtId);
  world.agriculturalLand?.delete(districtId);
  world.occupation.mesoById.delete(districtId);
  world.occupation.dirtyMesoIds.add(districtId);
  world.units = world.units.filter((unit) => !(unit.regionId === districtId && unit.domain === "land"));
  for (const unit of world.units) {
    if (unit.moveTargetId === districtId) unit.moveTargetId = null;
    if (unit.moveToId === districtId) { unit.moveToId = null; unit.moveFromId = null; unit.moveProgressMs = 0; }
  }
  refreshAfterTerrainChange(world);
  if (owner) recordSimulationEvent(world, { category: "politics", nationIds: [owner.id], message: `Land sunk in ${owner.id}: a district vanishes beneath the waves.` });
  return true;
}
