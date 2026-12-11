import { getWarCapitalFalls, syncWarBaseline } from "./war-baseline";
import { updateRecentAcquisitions } from "./recent-acquisitions";
import { withdrawAmphibiousOperationsForPeace } from "./amphibious";
import { warFatigueKey } from "./diplomatic-peace";
import { recordTerritorialClaimOutcome, type TerritorialClaimObjective } from "./territorial-claim-objective";
import { updateFactionGovernments } from "./factions";
import { establishExileGovernment, updateExileGovernments } from "./exile-government";
import { updateTerritorialClaims } from "./territorial-claims";
import { allFieldUnits } from "./mobilization";
import type { MacroRegion } from "../worldgen/macro-region";
import type { MesoRegion } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { WORLD_BALANCE } from "../data/balance";
import type { UnitState } from "./unit";
import { buildWarAdjacency, isAtWar } from "./war-state";
import { isNationActive } from "./nation-active";
import type { WorldState } from "./world-state";
import { getMacroAdjacency, getMesoById } from "./world-cache";
import { getCityCountsByNation } from "./city-counts";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { concludePeace } from "./diplomatic-peace";
import { getNationalMilitaryStrength } from "./diplomatic-crises";
import { getSubjectOverlord, installSubjectGovernment } from "./subject-governments";
import { createPeaceBorderContext, getPeaceBorderIssue } from "./peace-borders";
import type { TerritoryTransfer } from "./territory-transfer";

export function updateSurrender(world: WorldState): void {
  if (world.nations.length === 0) {
    return;
  }

  const mesoById = getMesoById(world);

  const mesoByNation = collectMesoByNation(world.macroRegions, mesoById);
  const occupationByMesoId = world.occupation.mesoById;
  const dirtyOccupationMesoIds = world.occupation.dirtyMesoIds;
  const nationById = new Map<NationId, WorldState["nations"][number]>();
  for (const nation of world.nations) {
    nationById.set(nation.id, nation);
  }
  const warAdjacency = buildWarAdjacency(world.wars);
  const unitCountsByNation = collectUnitCountsByNation(allFieldUnits(world));
  for (const unit of allFieldUnits(world)) if (unit.volunteerOriginId && unit.volunteerOriginId !== unit.nationId) {
    unitCountsByNation.set(unit.volunteerOriginId, (unitCountsByNation.get(unit.volunteerOriginId) ?? 0) + 1);
  }
  const occupationCountsByNation = collectOccupationCountsByNation(
    mesoByNation,
    occupationByMesoId,
  );
  const cityCountsByNation = getCityCountsByNation(world);
  const surrenderBalance = WORLD_BALANCE.war.surrender;
  const cooperationBalance = WORLD_BALANCE.war.cooperation;

  const surrendering: NationId[] = [];
  const decisive = new Set<NationId>();
  for (const nation of world.nations) {
    if (!isNationActive(nation)) {
      continue;
    }
    const isAtWar = (warAdjacency.get(nation.id)?.size ?? 0) > 0;
    const unitCount = unitCountsByNation.get(nation.id) ?? 0;
    const currentCities = cityCountsByNation.get(nation.id) ?? 0;
    // Defeat is judged against the strength the nation had when this war spell began.
    const baseline = syncWarBaseline(nation, isAtWar, currentCities, unitCount);
    if (!baseline) {
      nation.surrenderScore = 0;
      continue;
    }

    const mesoIds = mesoByNation.get(nation.id) ?? [];
    const occupiedCount = occupationCountsByNation.get(nation.id) ?? 0;
    const occupationRatio = mesoIds.length > 0 ? occupiedCount / mesoIds.length : 0;
    const capitalFallRatio = clamp(
      getWarCapitalFalls(nation) / Math.max(1, surrenderBalance.capitalFallMax),
      0,
      1,
    );
    const cityLossRatio = clamp(1 - currentCities / baseline.cities, 0, 1);
    const unitLossRatio = clamp(1 - unitCount / baseline.units, 0, 1);
    const baseSurrenderScore =
      occupationRatio * surrenderBalance.occupationWeight +
      capitalFallRatio * surrenderBalance.capitalFallWeight +
      cityLossRatio * surrenderBalance.cityLossWeight +
      unitLossRatio * surrenderBalance.unitLossWeight;
    const cooperationRange = Math.max(
      0.0001,
      cooperationBalance.max - cooperationBalance.min,
    );
    const normalizedCooperation = clamp(
      (nation.warCooperation - cooperationBalance.min) / cooperationRange,
      0,
      1,
    );
    const cooperationMultiplier =
      cooperationBalance.surrenderMultiplierAtMin +
      (cooperationBalance.surrenderMultiplierAtMax -
        cooperationBalance.surrenderMultiplierAtMin) *
        normalizedCooperation;
    const surrenderScore = baseSurrenderScore * cooperationMultiplier;
    nation.surrenderScore = surrenderScore;

    const exile = world.exileGovernments?.byNationId.get(nation.id);
    const reforming = exile?.status === "restored" && world.time.slowTick < exile.graceUntilSlowTick &&
      !occupationByMesoId.has(nation.capitalMesoId);
    if (unitCount <= 0 && !reforming) {
      // A nation with no army left cannot bargain and is carved up whole.
      surrendering.push(nation.id);
      decisive.add(nation.id);
      continue;
    }

    if (surrenderScore >= surrenderBalance.threshold) {
      surrendering.push(nation.id);
      // Only a crushed nation is carved up whole; otherwise it gives up what the enemy holds.
      if (occupationRatio >= PARTITION_OCCUPATION || (getWarCapitalFalls(nation) > 0 && occupationRatio >= PARTITION_OCCUPATION_WITH_CAPITAL)) {
        decisive.add(nation.id);
      }
      continue;
    }

    if (mesoIds.length === 0) {
      continue;
    }
    if (isFullyOccupied(nation.id, mesoIds, occupationByMesoId)) {
      surrendering.push(nation.id);
      decisive.add(nation.id);
    }
  }

  if (surrendering.length === 0) {
    return;
  }

  let occupationChanged = false;
  let territoryChanged = false;
  let buildingChanged = false;
  const surrenderedThisTick: NationId[] = [];
  let endedClaims: TerritorialClaimObjective[] | undefined;
  const eliminatedNationIds = new Set<NationId>();

  for (const surrenderNationId of surrendering) {
    const macroIds = nationById.get(surrenderNationId)?.macroRegionIds ?? [];
    if (macroIds.length === 0) {
      continue;
    }

    const contributions = collectWarContributions(world, surrenderNationId);
    if (!decisive.has(surrenderNationId) && settleLimitedSurrender(world, surrenderNationId, macroIds, contributions)) {
      territoryChanged = true;
      occupationChanged = true;
      continue;
    }
    const allocation = allocateMacroCounts(macroIds.length, contributions);
    if (allocation.size === 0) {
      continue;
    }

    const occupancyByMacro = collectMacroOccupancy(
      world.macroRegions,
      occupationByMesoId,
      new Set(allocation.keys()),
    );
    const assignments = assignMacroRegions(
      macroIds,
      allocation,
      contributions,
      occupancyByMacro,
      getMacroAdjacency(world),
      new Map(world.macroRegions.map((macro) => [macro.id, macro.nationId])),
    );
    const uprising = world.wars.find((war) => war.cause === "subject-uprising" && war.aggressorId === surrenderNationId &&
      !!nationById.get(war.defenderId)?.macroRegionIds.length && !surrendering.includes(war.defenderId));
    const restored = uprising?.uprisingProvinces?.filter((id) => macroIds.includes(id)) ?? [];
    if (uprising) for (const id of restored) assignments.set(id, uprising.defenderId);

    updateTerritorialClaims(world);
    if (assignments.size && !restored.length) establishExileGovernment(world, surrenderNationId, new Set(surrendering));
    const didChange = applyAssignments(
      surrenderNationId,
      assignments,
      world.macroRegions,
      nationById,
      occupationByMesoId,
      mesoById,
      dirtyOccupationMesoIds,
      world,
      new Set(restored),
    );
    occupationChanged ||= didChange.occupationChanged;
    territoryChanged ||= didChange.territoryChanged;
    buildingChanged ||= didChange.buildingChanged;

    if (didChange.territoryChanged) {
      if (uprising && restored.length) recordSimulationEvent(world, {
        category: "military", nationIds: [uprising.defenderId, surrenderNationId],
        message: `${uprising.defenderId} recovered ${restored.length} provinces after suppressing the uprising.`,
      });
      surrenderedThisTick.push(surrenderNationId);
      countSurrenderOutcome(world, "partitions");
      const remainingMacroIds = nationById.get(surrenderNationId)?.macroRegionIds ?? [];
      if (remainingMacroIds.length === 0) {
        eliminatedNationIds.add(surrenderNationId);
      }
      world.wars = world.wars.filter((war) => {
        const continues = war.nationAId !== surrenderNationId && war.nationBId !== surrenderNationId;
        if (!continues) {
          if (war.claimObjective) (endedClaims ??= []).push(war.claimObjective);
          const survivorId = war.nationAId === surrenderNationId ? war.nationBId : war.nationAId;
          withdrawAmphibiousOperationsForPeace(world, war.nationAId, war.nationBId, survivorId);
          const key = warFatigueKey(war);
          world.warNegotiations?.active.delete(key);
          world.diplomacy?.fatigueByWarId.delete(key);
        }
        return continues;
      });
      world.battles = world.battles.filter(
        (battle) =>
          battle.attackerNationId !== surrenderNationId &&
          battle.defenderNationId !== surrenderNationId,
      );
    }
  }

  if (eliminatedNationIds.size > 0) {
    const releasedOccupation = releaseOccupationForEliminatedNations(
      world.occupation.mesoById,
      world.occupation.macroById,
      world.occupation.dirtyMesoIds,
      eliminatedNationIds,
      world.macroRegions,
    );
    occupationChanged ||= releasedOccupation;
  }

  if (buildingChanged) {
    world.buildingVersion += 1;
  }
  if (occupationChanged) {
    world.occupation.version += 1;
  }
  if (territoryChanged) {
    repatriateUnitsAfterSurrender(
      world,
      mesoById,
      new Set(surrenderedThisTick),
    );
    world.territoryVersion += 1;
    if (endedClaims) {
      for (const claim of endedClaims) recordTerritorialClaimOutcome(world, claim, "surrender", "territorial settlement after surrender");
    }
    updateTerritorialClaims(world);
    updateExileGovernments(world);
    updateFactionGovernments(world);
  }
}

/** Occupied share of a nation that lets the victors carve it up whole. */
export const PARTITION_OCCUPATION = 0.75;
/** Occupied share that, after the capital fell in this war, lets the victors carve the nation up whole. */
export const PARTITION_OCCUPATION_WITH_CAPITAL = 0.5;
/** Share of a province an enemy must hold for the province to be ceded in a limited surrender. */
export const CESSION_PROVINCE_SHARE = 0.5;
/** Strength lead over the loser at which the main victor also makes it a subject. */
export const VASSALIZATION_STRENGTH_RATIO = 3;

/** How surrenders have ended, counted for diagnostics. */
export interface SurrenderOutcomes {
  partitions: number;
  cessions: number;
  vassalizations: number;
}

function countSurrenderOutcome(world: WorldState, kind: keyof SurrenderOutcomes): void {
  const outcomes = world.surrenderOutcomes ??= { partitions: 0, cessions: 0, vassalizations: 0 };
  outcomes[kind] += 1;
}

/**
 * Ends a surrender short of partition: provinces mostly held by an enemy go to that enemy,
 * a far stronger main victor takes the rest as a subject, and every war of the loser ends in peace.
 *
 * @param world World to update.
 * @param loserId The surrendering nation.
 * @param macroIds Provinces it owns.
 * @param contributions War contribution of each enemy.
 * @returns False when nothing short of partition applies, so the caller partitions.
 */
function settleLimitedSurrender(world: WorldState, loserId: NationId, macroIds: MacroRegion["id"][],
  contributions: Map<NationId, number>): boolean {
  if (getWarDeclarationMode(world) !== "diplomacy" || contributions.size === 0) return false;
  const occupancy = collectMacroOccupancy(world.macroRegions, world.occupation.mesoById, new Set(contributions.keys()));
  const macroById = new Map(world.macroRegions.map((macro) => [macro.id, macro] as const));
  const cessions = new Map<MacroRegion["id"], NationId>();
  const held: { macroId: MacroRegion["id"]; occupier: NationId; count: number }[] = [];
  for (const macroId of macroIds) {
    const size = macroById.get(macroId)?.mesoRegionIds.length ?? 0;
    const [occupier, count] = [...(occupancy.get(macroId) ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
    if (!occupier || !count || size === 0) continue;
    if (count / size >= CESSION_PROVINCE_SHARE) cessions.set(macroId, occupier);
    held.push({ macroId, occupier, count });
  }
  if (cessions.size >= macroIds.length) return false;
  keepContiguousCessions(world, loserId, cessions, macroById);
  // A beaten nation always gives up at least the border province the enemy holds most of.
  if (cessions.size === 0 && macroIds.length > 1) {
    for (const { macroId, occupier } of held.sort((a, b) => b.count - a.count || a.macroId.localeCompare(b.macroId))) {
      const trial = new Map([[macroId, occupier]]);
      keepContiguousCessions(world, loserId, trial, macroById);
      if (trial.size) { cessions.set(macroId, occupier); break; }
    }
  }
  const nationById = new Map(world.nations.map((nation) => [nation.id, nation] as const));
  applyAssignments(loserId, cessions, world.macroRegions, nationById, world.occupation.mesoById, getMesoById(world),
    world.occupation.dirtyMesoIds, world, new Set());
  world.occupation.version += 1;
  world.territoryVersion += 1;
  countSurrenderOutcome(world, "cessions");
  const victorId = [...contributions].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
  const vassalize = !getSubjectOverlord(world, loserId) && !getSubjectOverlord(world, victorId) &&
    getNationalMilitaryStrength(world, victorId) >= VASSALIZATION_STRENGTH_RATIO * Math.max(1, getNationalMilitaryStrength(world, loserId));
  for (const war of world.wars.filter((item) => item.nationAId === loserId || item.nationBId === loserId)) {
    const enemyId = war.nationAId === loserId ? war.nationBId : war.nationAId;
    concludePeace(world, loserId, enemyId, "surrender", true);
  }
  if (vassalize) {
    installSubjectGovernment(world, victorId, loserId);
    countSurrenderOutcome(world, "vassalizations");
  }
  recordSimulationEvent(world, { category: "military", nationIds: [loserId, victorId],
    message: `${loserId} surrendered, ceding ${cessions.size} provinces${vassalize ? ` and submitting to ${victorId}` : ""}.` });
  return true;
}

/**
 * Drops every cession that would leave a detached enclave or split the loser, growing the
 * accepted set from each victor's border so chains of provinces still pass together.
 *
 * @param world World being settled.
 * @param loserId The surrendering nation.
 * @param cessions Province to victor; trimmed in place.
 * @param macroById Provinces by id.
 */
function keepContiguousCessions(world: WorldState, loserId: NationId, cessions: Map<MacroRegion["id"], NationId>,
  macroById: Map<MacroRegion["id"], MacroRegion>): void {
  const pending = new Map(cessions);
  cessions.clear();
  const context = createPeaceBorderContext(world);
  const legsWith = (macroId: MacroRegion["id"], victor: NationId): TerritoryTransfer[] => {
    const byVictor = new Map<NationId, MacroRegion["id"][]>();
    for (const [id, to] of [...cessions, [macroId, victor] as const]) (byVictor.get(to) ?? byVictor.set(to, []).get(to)!).push(id);
    return [...byVictor].map(([to, ids]) => ({ from: loserId, to, regionIds: ids.flatMap((id) => macroById.get(id)?.mesoRegionIds ?? []) }));
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const [macroId, victor] of [...pending].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (getPeaceBorderIssue(world, legsWith(macroId, victor), context)) continue;
      cessions.set(macroId, victor);
      pending.delete(macroId);
      grew = true;
    }
  }
}

function collectMesoByNation(
  macroRegions: MacroRegion[],
  mesoById: Map<MesoRegion["id"], MesoRegion>,
): Map<NationId, MesoRegion["id"][]> {
  const result = new Map<NationId, MesoRegion["id"][]>();
  for (const macro of macroRegions) {
    let list = result.get(macro.nationId);
    if (!list) {
      list = [];
      result.set(macro.nationId, list);
    }
    for (const mesoId of macro.mesoRegionIds) {
      const meso = mesoById.get(mesoId);
      if (!meso || meso.type === "sea") {
        continue;
      }
      list.push(mesoId);
    }
  }
  return result;
}

function isFullyOccupied(
  nationId: NationId,
  mesoIds: MesoRegion["id"][],
  occupationByMesoId: Map<MesoRegion["id"], NationId>,
): boolean {
  for (const mesoId of mesoIds) {
    const occupier = occupationByMesoId.get(mesoId);
    if (!occupier || occupier === nationId) {
      return false;
    }
  }
  return true;
}

function collectWarContributions(
  world: WorldState,
  surrenderedNationId: NationId,
): Map<NationId, number> {
  const contributions = new Map<NationId, number>();
  for (const war of world.wars) {
    let enemy: NationId | null = null;
    if (war.nationAId === surrenderedNationId) {
      enemy = war.nationBId;
    } else if (war.nationBId === surrenderedNationId) {
      enemy = war.nationAId;
    }
    if (!enemy) {
      continue;
    }
    const value = war.contributionByNationId.get(enemy) ?? 0;
    contributions.set(enemy, (contributions.get(enemy) ?? 0) + value);
  }

  if (sumValues(contributions) > 0) {
    return contributions;
  }

  const occupationCounts = new Map<NationId, number>();
  const nation = world.nations.find((entry) => entry.id === surrenderedNationId);
  if (!nation) {
    return contributions;
  }
  const macroById = new Map<MacroRegion["id"], MacroRegion>();
  for (const macro of world.macroRegions) {
    macroById.set(macro.id, macro);
  }

  for (const macroId of nation.macroRegionIds) {
    const macro = macroById.get(macroId);
    if (!macro) {
      continue;
    }
    for (const mesoId of macro.mesoRegionIds) {
      const occupier = world.occupation.mesoById.get(mesoId);
      // Another state may already have surrendered earlier in this pass.
      if (!occupier || !contributions.has(occupier)) {
        continue;
      }
      occupationCounts.set(occupier, (occupationCounts.get(occupier) ?? 0) + 1);
    }
  }

  if (sumValues(occupationCounts) > 0) {
    return occupationCounts;
  }

  for (const war of world.wars) {
    if (war.nationAId === surrenderedNationId) {
      contributions.set(war.nationBId, 1);
    } else if (war.nationBId === surrenderedNationId) {
      contributions.set(war.nationAId, 1);
    }
  }

  return contributions;
}

function allocateMacroCounts(
  total: number,
  contributions: Map<NationId, number>,
): Map<NationId, number> {
  const allocation = new Map<NationId, number>();
  if (total <= 0 || contributions.size === 0) {
    return allocation;
  }

  let totalContribution = sumValues(contributions);
  const entries = [...contributions.entries()];
  if (totalContribution <= 0) {
    totalContribution = entries.length;
    for (const [nationId] of entries) {
      contributions.set(nationId, 1);
    }
  }

  const remainders: Array<{ nationId: NationId; remainder: number; weight: number }> = [];
  let assigned = 0;
  for (const [nationId, value] of entries) {
    if (value <= 0) {
      allocation.set(nationId, 0);
      continue;
    }
    const raw = (total * value) / totalContribution;
    const count = Math.floor(raw);
    assigned += count;
    allocation.set(nationId, count);
    remainders.push({ nationId, remainder: raw - count, weight: value });
  }

  const remaining = total - assigned;
  if (remaining > 0) {
    remainders.sort((a, b) => {
      if (a.remainder !== b.remainder) {
        return b.remainder - a.remainder;
      }
      return b.weight - a.weight;
    });
    for (let i = 0; i < remaining; i += 1) {
      const entry = remainders[i % remainders.length];
      allocation.set(entry.nationId, (allocation.get(entry.nationId) ?? 0) + 1);
    }
  }

  return allocation;
}

function collectMacroOccupancy(
  macroRegions: MacroRegion[],
  occupationByMesoId: Map<MesoRegion["id"], NationId>,
  eligibleEnemies: Set<NationId>,
): Map<MacroRegion["id"], Map<NationId, number>> {
  const result = new Map<MacroRegion["id"], Map<NationId, number>>();
  for (const macro of macroRegions) {
    const counts = new Map<NationId, number>();
    for (const mesoId of macro.mesoRegionIds) {
      const occupier = occupationByMesoId.get(mesoId);
      if (!occupier || !eligibleEnemies.has(occupier)) {
        continue;
      }
      counts.set(occupier, (counts.get(occupier) ?? 0) + 1);
    }
    result.set(macro.id, counts);
  }
  return result;
}

function assignMacroRegions(
  macroIds: MacroRegion["id"][],
  allocation: Map<NationId, number>,
  contributions: Map<NationId, number>,
  occupancyByMacro: Map<MacroRegion["id"], Map<NationId, number>>,
  adjacency: ReadonlyMap<MacroRegion["id"], ReadonlySet<MacroRegion["id"]>>,
  owners: ReadonlyMap<MacroRegion["id"], NationId>,
): Map<MacroRegion["id"], NationId> {
  const assignments = new Map<MacroRegion["id"], NationId>();
  const pending = new Set(macroIds);
  const remaining = new Map(allocation);
  const victors = [...allocation].filter(([, count]) => count > 0).map(([id]) => id);
  const eligibleVictors = new Set(victors);
  const hasQuota = (id: NationId) => Number((remaining.get(id) ?? 0) > 0);
  const contribution = (id: NationId) => contributions.get(id) ?? 0;
  const occupy = (id: MacroRegion["id"], victor: NationId) => occupancyByMacro.get(id)?.get(victor) ?? 0;
  const assign = (id: MacroRegion["id"], victor: NationId) => {
    pending.delete(id);
    assignments.set(id, victor);
    remaining.set(victor, (remaining.get(victor) ?? 0) - 1);
  };

  while (pending.size > 0) {
    const frontier: { id: MacroRegion["id"]; victor: NationId; sharedBorder: number }[] = [];
    for (const id of pending) {
      const borderingVictors = new Map<NationId, number>();
      for (const neighbor of adjacency.get(id) ?? []) {
        const owner = assignments.get(neighbor) ?? owners.get(neighbor);
        if (owner && eligibleVictors.has(owner)) borderingVictors.set(owner, (borderingVictors.get(owner) ?? 0) + 1);
      }
      for (const [victor, sharedBorder] of borderingVictors) frontier.push({ id, victor, sharedBorder });
    }

    // Each concession grows from an existing border. Contribution targets can
    // yield when another province would otherwise become a detached holding.
    const next = frontier.sort((a, b) => hasQuota(b.victor) - hasQuota(a.victor) ||
      occupy(b.id, b.victor) - occupy(a.id, a.victor) ||
      b.sharedBorder - a.sharedBorder || contribution(b.victor) - contribution(a.victor) ||
      a.id.localeCompare(b.id) || a.victor.localeCompare(b.victor))[0];
    if (next) {
      assign(next.id, next.victor);
      continue;
    }

    // Overseas territories without a land connection to a victor are kept together.
    const component = new Set<MacroRegion["id"]>([pending.values().next().value!]);
    for (const id of component) {
      for (const neighbor of adjacency.get(id) ?? []) if (pending.has(neighbor)) component.add(neighbor);
    }
    const occupation = new Map(victors.map((victor) =>
      [victor, [...component].reduce((total, id) => total + occupy(id, victor), 0)]));
    const victor = victors.sort((a, b) => (occupation.get(b) ?? 0) - (occupation.get(a) ?? 0) ||
      hasQuota(b) - hasQuota(a) || contribution(b) - contribution(a) || a.localeCompare(b))[0]!;
    for (const id of component) assign(id, victor);
  }

  return assignments;
}

function applyAssignments(
  surrenderedNationId: NationId,
  assignments: Map<MacroRegion["id"], NationId>,
  macroRegions: MacroRegion[],
  nationById: Map<NationId, WorldState["nations"][number]>,
  occupationByMesoId: Map<MesoRegion["id"], NationId>,
  mesoById: Map<MesoRegion["id"], MesoRegion>,
  dirtyMesoIds: Set<MesoRegion["id"]>,
  world: WorldState,
  restored: ReadonlySet<MacroRegion["id"]>,
): { territoryChanged: boolean; occupationChanged: boolean; buildingChanged: boolean } {
  if (assignments.size === 0) {
    return { territoryChanged: false, occupationChanged: false, buildingChanged: false };
  }

  const macroById = new Map<MacroRegion["id"], MacroRegion>();
  for (const macro of macroRegions) {
    macroById.set(macro.id, macro);
  }

  let territoryChanged = false;
  let occupationChanged = false;
  let buildingChanged = false;
  const surrenderedNation = nationById.get(surrenderedNationId);
  const acquired = new Map<NationId, MesoRegion["id"][]>();
  for (const [macroId, newOwnerId] of assignments.entries()) {
    const macro = macroById.get(macroId);
    if (!macro) {
      continue;
    }
    if (macro.nationId === newOwnerId) {
      continue;
    }
    const oldOwnerId = macro.nationId;
    macro.nationId = newOwnerId;
    for (const id of macro.mesoRegionIds) world.regionalNegotiations?.delete(id);
    macro.isCore = false;
    territoryChanged = true;

    if (oldOwnerId === surrenderedNationId) {
      for (const mesoId of macro.mesoRegionIds) {
        const meso = mesoById.get(mesoId);
        if (meso && meso.building === "capital") {
          meso.building = "city";
          buildingChanged = true;
        }
      }
    }

    const newOwner = nationById.get(newOwnerId);
    if (newOwner && !newOwner.macroRegionIds.includes(macroId)) {
      newOwner.macroRegionIds.push(macroId);
    }

    if (surrenderedNation) {
      surrenderedNation.macroRegionIds = surrenderedNation.macroRegionIds.filter(
        (id) => id !== macroId,
      );
    } else {
      const oldOwner = nationById.get(oldOwnerId);
      if (oldOwner) {
        oldOwner.macroRegionIds = oldOwner.macroRegionIds.filter((id) => id !== macroId);
      }
    }

    if (restored.has(macroId)) updateRecentAcquisitions(world, newOwnerId, macro.mesoRegionIds, false);
    else {
      const districts = acquired.get(newOwnerId);
      if (districts) districts.push(...macro.mesoRegionIds);
      else acquired.set(newOwnerId, [...macro.mesoRegionIds]);
    }
    for (const mesoId of macro.mesoRegionIds) {
      if (occupationByMesoId.delete(mesoId)) {
        dirtyMesoIds.add(mesoId);
        occupationChanged = true;
      }
    }
  }

  for (const [owner, ids] of acquired) updateRecentAcquisitions(world, owner, ids, true);
  return { territoryChanged, occupationChanged, buildingChanged };
}

function sumValues(values: Map<NationId, number>): number {
  let total = 0;
  for (const value of values.values()) {
    total += value;
  }
  return total;
}

function collectOccupationCountsByNation(
  mesoByNation: Map<NationId, MesoRegion["id"][]>,
  occupationByMesoId: Map<MesoRegion["id"], NationId>,
): Map<NationId, number> {
  const counts = new Map<NationId, number>();
  for (const [nationId, mesoIds] of mesoByNation.entries()) {
    let occupied = 0;
    for (const mesoId of mesoIds) {
      const occupier = occupationByMesoId.get(mesoId);
      if (occupier && occupier !== nationId) {
        occupied += 1;
      }
    }
    counts.set(nationId, occupied);
  }
  return counts;
}

function collectUnitCountsByNation(units: UnitState[]): Map<NationId, number> {
  const counts = new Map<NationId, number>();
  for (const unit of units) {
    counts.set(unit.nationId, (counts.get(unit.nationId) ?? 0) + 1);
  }
  return counts;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function releaseOccupationForEliminatedNations(
  occupationByMesoId: Map<MesoRegion["id"], NationId>,
  occupationByMacroId: Map<MacroRegion["id"], NationId>,
  dirtyMesoIds: Set<MesoRegion["id"]>,
  eliminatedNationIds: Set<NationId>,
  macroRegions: MacroRegion[],
): boolean {
  if (eliminatedNationIds.size === 0) {
    return false;
  }

  let mesoChanged = false;
  for (const [mesoId, occupier] of occupationByMesoId.entries()) {
    if (!eliminatedNationIds.has(occupier)) {
      continue;
    }
    occupationByMesoId.delete(mesoId);
    dirtyMesoIds.add(mesoId);
    mesoChanged = true;
  }

  const nextMacroOccupation = computeMacroOccupation(
    macroRegions,
    occupationByMesoId,
    WORLD_BALANCE.war.macroOccupationRatio,
  );
  const macroChanged = !mapsEqual(nextMacroOccupation, occupationByMacroId);
  if (macroChanged) {
    for (const macro of macroRegions) {
      if (occupationByMacroId.get(macro.id) === nextMacroOccupation.get(macro.id)) {
        continue;
      }
      for (const mesoId of macro.mesoRegionIds) {
        dirtyMesoIds.add(mesoId);
      }
    }
    occupationByMacroId.clear();
    for (const [macroId, occupier] of nextMacroOccupation.entries()) {
      occupationByMacroId.set(macroId, occupier);
    }
  }

  return mesoChanged || macroChanged;
}

function computeMacroOccupation(
  macroRegions: MacroRegion[],
  mesoOccupation: Map<MesoRegion["id"], NationId>,
  threshold: number,
): Map<MacroRegion["id"], NationId> {
  const macroOccupation = new Map<MacroRegion["id"], NationId>();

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
      if (count > bestCount) {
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

function repatriateUnitsAfterSurrender(
  world: WorldState,
  mesoById: Map<MesoRegion["id"], MesoRegion>,
  surrenderedNationIds: Set<NationId>,
): void {
  if (world.units.length === 0) {
    return;
  }

  const neighborsById = new Map<MesoRegion["id"], MesoRegion["id"][]>();
  for (const meso of world.mesoRegions) {
    neighborsById.set(
      meso.id,
      meso.neighbors.map((neighbor) => neighbor.id),
    );
  }

  const ownerByMesoId = buildOwnerByMesoId(world.macroRegions);
  const ownedMesoByNation = collectMesoByNation(world.macroRegions, mesoById);
  const warAdjacency = buildWarAdjacency(world.wars);
  const nearestCache = new Map<NationId, Map<MesoRegion["id"], MesoRegion["id"]>>();

  let changed = false;
  const remainingUnits: UnitState[] = [];

  for (const unit of world.units) {
    const ownedMesoIds = ownedMesoByNation.get(unit.nationId) ?? [];
    if (ownedMesoIds.length === 0) {
      if (surrenderedNationIds.has(unit.nationId)) {
        changed = true;
        const origin = world.nations.find((nation) => nation.id === unit.volunteerOriginId && nation.macroRegionIds.length);
        if (origin) {
          unit.nationId = origin.id; unit.regionId = origin.capitalMesoId;
          unit.moveTargetId = null; unit.moveFromId = null; unit.moveToId = null; unit.moveProgressMs = 0;
          remainingUnits.push(unit);
        }
        continue;
      }
      remainingUnits.push(unit);
      continue;
    }

    const owner = ownerByMesoId.get(unit.regionId);
    if (!owner || owner === unit.nationId) {
      remainingUnits.push(unit);
      continue;
    }
    if (isAtWar(unit.nationId, owner, warAdjacency)) {
      remainingUnits.push(unit);
      continue;
    }

    if (unit.domain === "naval") {
      // A foreign port can change hands during the settlement. Ships leave it by sea.
      const sea = neighborsById.get(unit.regionId)?.find((id) => mesoById.get(id)?.type === "sea");
      if (sea) {
        unit.regionId = sea;
        resetUnitMovement(unit);
        for (const cargo of unit.cargoUnits) cargo.regionId = sea;
      }
      remainingUnits.push(unit);
      continue;
    }

    let nearestByMeso = nearestCache.get(unit.nationId);
    if (!nearestByMeso) {
      nearestByMeso = computeNearestOwnedMeso(
        ownedMesoIds,
        neighborsById,
        mesoById,
      );
      nearestCache.set(unit.nationId, nearestByMeso);
    }

    const fallback = ownedMesoIds[0];
    const targetId = nearestByMeso.get(unit.regionId) ?? fallback;
    if (targetId) {
      unit.regionId = targetId;
      resetUnitMovement(unit);
      remainingUnits.push(unit);
      changed = true;
    } else if (surrenderedNationIds.has(unit.nationId)) {
      changed = true;
    } else {
      remainingUnits.push(unit);
    }
  }

  if (changed) {
    world.units = remainingUnits;
  }
}

function computeNearestOwnedMeso(
  ownedMesoIds: MesoRegion["id"][],
  neighborsById: Map<MesoRegion["id"], MesoRegion["id"][]>,
  mesoById: Map<MesoRegion["id"], MesoRegion>,
): Map<MesoRegion["id"], MesoRegion["id"]> {
  const nearest = new Map<MesoRegion["id"], MesoRegion["id"]>();
  const queue: MesoRegion["id"][] = [];

  for (const mesoId of ownedMesoIds) {
    if (nearest.has(mesoId)) {
      continue;
    }
    const meso = mesoById.get(mesoId);
    if (!meso || !isPassable(meso)) {
      continue;
    }
    nearest.set(mesoId, mesoId);
    queue.push(mesoId);
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const source = nearest.get(current);
    if (!source) {
      continue;
    }
    const neighbors = neighborsById.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (nearest.has(neighbor)) {
        continue;
      }
      const meso = mesoById.get(neighbor);
      if (!meso || !isPassable(meso)) {
        continue;
      }
      nearest.set(neighbor, source);
      queue.push(neighbor);
    }
  }

  return nearest;
}

function resetUnitMovement(unit: UnitState): void {
  unit.moveTargetId = null;
  unit.moveFromId = null;
  unit.moveToId = null;
  unit.moveProgressMs = 0;
}

function buildOwnerByMesoId(
  macroRegions: MacroRegion[],
): Map<MesoRegion["id"], NationId> {
  const ownerByMesoId = new Map<MesoRegion["id"], NationId>();
  for (const macro of macroRegions) {
    for (const mesoId of macro.mesoRegionIds) {
      ownerByMesoId.set(mesoId, macro.nationId);
    }
  }
  return ownerByMesoId;
}

function isPassable(meso: MesoRegion): boolean {
  return meso.type !== "sea";
}
