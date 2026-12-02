import { WORLD_BALANCE } from "../data/balance";
import type { MacroRegion, MacroRegionId } from "../worldgen/macro-region";
import type { MesoRegion, MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { UnitState } from "./unit";
import type { WorldState } from "./world-state";
import { getOwnerByMesoId } from "./world-cache";
import { buildWarAdjacency, isAtWar } from "./war-state";

export interface OccupationState {
  mesoById: Map<MesoRegionId, NationId>;
  macroById: Map<MacroRegionId, NationId>;
  dirtyMesoIds: Set<MesoRegionId>;
  version: number;
}

export function createOccupationState(): OccupationState {
  return {
    mesoById: new Map(),
    macroById: new Map(),
    dirtyMesoIds: new Set(),
    version: 0,
  };
}

export function updateOccupation(world: WorldState): void {
  const warAdjacency = buildWarAdjacency(world.wars);
  const ownerByMesoId = getOwnerByMesoId(world);
  const unitsByMesoId = collectUnitsByMeso(world.units);
  const mesoOccupation = new Map<MesoRegionId, NationId>(world.occupation.mesoById);
  const dirtyMesoIds = new Set<MesoRegionId>();
  let mesoChanged = false;

  // Only regions holding units or an existing occupation can change state.
  const candidates = collectCandidateMesos(world, unitsByMesoId, mesoOccupation);
  for (const meso of candidates) {
    if (!isPassable(meso)) {
      if (mesoOccupation.delete(meso.id)) {
        dirtyMesoIds.add(meso.id);
        mesoChanged = true;
      }
      continue;
    }
    const owner = ownerByMesoId.get(meso.id);
    if (!owner) {
      if (mesoOccupation.delete(meso.id)) {
        dirtyMesoIds.add(meso.id);
        mesoChanged = true;
      }
      continue;
    }

    const units = unitsByMesoId.get(meso.id) ?? [];
    if (units.some((unit) => unit.nationId === owner)) {
      if (mesoOccupation.delete(meso.id)) {
        dirtyMesoIds.add(meso.id);
        mesoChanged = true;
      }
      continue;
    }

    const current = mesoOccupation.get(meso.id);
    // A rival can take an abandoned occupation only when hostile to both sides.
    const contenders = current && current !== owner
      ? units.filter((unit) => isAtWar(unit.nationId, current, warAdjacency))
      : units;
    if (current && units.some((unit) => unit.nationId === current)) continue;

    const occupier = pickOccupier(contenders, owner, warAdjacency);
    if (occupier && occupier !== current) {
      mesoOccupation.set(meso.id, occupier);
      dirtyMesoIds.add(meso.id);
      mesoChanged = true;
    }
  }

  // Macro occupation depends only on meso occupation and macro ownership.
  const lastSignature = macroSignatureByOccupation.get(world.occupation);
  const needsMacroRecompute =
    mesoChanged ||
    lastSignature === undefined ||
    lastSignature.mesoById !== world.occupation.mesoById ||
    lastSignature.mesoCount !== world.occupation.mesoById.size ||
    lastSignature.territoryVersion !== world.territoryVersion;
  const macroOccupation = needsMacroRecompute
    ? computeMacroOccupation(
        world.macroRegions,
        mesoOccupation,
        WORLD_BALANCE.war.macroOccupationRatio,
      )
    : world.occupation.macroById;

  const macroChanged =
    needsMacroRecompute && !mapsEqual(macroOccupation, world.occupation.macroById);
  if (mesoChanged || macroChanged) {
    if (macroChanged) {
      markChangedMacroMesosDirty(
        world.macroRegions,
        world.occupation.macroById,
        macroOccupation,
        dirtyMesoIds,
      );
    }
    for (const mesoId of dirtyMesoIds) {
      world.occupation.dirtyMesoIds.add(mesoId);
    }
    world.occupation.mesoById = mesoOccupation;
    world.occupation.macroById = macroOccupation;
    world.occupation.version += 1;
  }
  macroSignatureByOccupation.set(world.occupation, {
    mesoById: world.occupation.mesoById,
    mesoCount: world.occupation.mesoById.size,
    territoryVersion: world.territoryVersion,
  });
}

interface MacroSignature {
  mesoById: Map<MesoRegionId, NationId>;
  mesoCount: number;
  territoryVersion: number;
}

const macroSignatureByOccupation = new WeakMap<OccupationState, MacroSignature>();
const mesoIndexByRegions = new WeakMap<MesoRegion[], Map<MesoRegionId, number>>();

/** Lists regions that hold units or an occupation, in world region order. */
function collectCandidateMesos(
  world: WorldState,
  unitsByMesoId: Map<MesoRegionId, UnitState[]>,
  mesoOccupation: Map<MesoRegionId, NationId>,
): MesoRegion[] {
  let indexById = mesoIndexByRegions.get(world.mesoRegions);
  if (!indexById || indexById.size !== world.mesoRegions.length) {
    indexById = new Map(world.mesoRegions.map((meso, index) => [meso.id, index]));
    mesoIndexByRegions.set(world.mesoRegions, indexById);
  }
  const ids = new Set<MesoRegionId>(unitsByMesoId.keys());
  for (const id of mesoOccupation.keys()) ids.add(id);
  const indices: number[] = [];
  for (const id of ids) {
    const index = indexById.get(id);
    if (index !== undefined) indices.push(index);
  }
  indices.sort((a, b) => a - b);
  return indices.map((index) => world.mesoRegions[index]);
}

function markChangedMacroMesosDirty(
  macroRegions: MacroRegion[],
  previous: Map<MacroRegionId, NationId>,
  next: Map<MacroRegionId, NationId>,
  dirtyMesoIds: Set<MesoRegionId>,
): void {
  for (const macro of macroRegions) {
    if (previous.get(macro.id) === next.get(macro.id)) {
      continue;
    }
    for (const mesoId of macro.mesoRegionIds) {
      dirtyMesoIds.add(mesoId);
    }
  }
}

function collectUnitsByMeso(units: UnitState[]): Map<MesoRegionId, UnitState[]> {
  const unitsByMesoId = new Map<MesoRegionId, UnitState[]>();
  for (const unit of units) {
    if (unit.domain !== "land" || unit.manpower <= 0 || unit.org <= 0) {
      continue;
    }
    const list = unitsByMesoId.get(unit.regionId);
    if (list) {
      list.push(unit);
    } else {
      unitsByMesoId.set(unit.regionId, [unit]);
    }
  }
  return unitsByMesoId;
}

function pickOccupier(
  units: UnitState[],
  owner: NationId,
  warAdjacency: ReturnType<typeof buildWarAdjacency>,
): NationId | null {
  const counts = new Map<NationId, number>();
  for (const unit of units) {
    if (unit.nationId === owner) {
      continue;
    }
    if (!isAtWar(unit.nationId, owner, warAdjacency)) {
      continue;
    }
    counts.set(unit.nationId, (counts.get(unit.nationId) ?? 0) + 1);
  }

  let bestNation: NationId | null = null;
  let bestCount = 0;
  for (const [nationId, count] of counts.entries()) {
    if (count > bestCount || (count === bestCount && bestNation !== null && nationId < bestNation)) {
      bestNation = nationId;
      bestCount = count;
    }
  }
  return bestNation;
}

function computeMacroOccupation(
  macroRegions: MacroRegion[],
  mesoOccupation: Map<MesoRegionId, NationId>,
  threshold: number,
): Map<MacroRegionId, NationId> {
  const macroOccupation = new Map<MacroRegionId, NationId>();

  for (const macro of macroRegions) {
    const total = macro.mesoRegionIds.length;
    if (total === 0) {
      continue;
    }

    const counts = new Map<NationId, number>();
    for (const mesoId of macro.mesoRegionIds) {
      const occupier = mesoOccupation.get(mesoId);
      if (!occupier || occupier === macro.nationId) {
        continue;
      }
      counts.set(occupier, (counts.get(occupier) ?? 0) + 1);
    }

    let bestNation: NationId | null = null;
    let bestCount = 0;
    for (const [nationId, count] of counts.entries()) {
      if (count > bestCount || (count === bestCount && bestNation !== null && nationId < bestNation)) {
        bestNation = nationId;
        bestCount = count;
      }
    }

    if (bestNation && bestCount / total >= threshold) {
      macroOccupation.set(macro.id, bestNation);
    }
  }

  return macroOccupation;
}

function isPassable(meso: MesoRegion): boolean {
  return meso.type !== "sea";
}

function mapsEqual<K, V>(a: Map<K, V>, b: Map<K, V>): boolean {
  if (a.size !== b.size) {
    return false;
  }
  for (const [key, value] of a.entries()) {
    if (b.get(key) !== value) {
      return false;
    }
  }
  return true;
}
