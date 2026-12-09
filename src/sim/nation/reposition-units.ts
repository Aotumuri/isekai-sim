import { getMovementWeatherFactor, setMovementWeather } from "../district-weather";
import { isAmphibiousOwnedUnit } from "../amphibious";
import { captureCampaignMarchLegs, clearCampaignMarchMissions, discardChangedMarchMissions, retainedRetargetProgress, type MovementLeg } from "./movement-continuity";
import { getPlayerNation, type PlayerNation } from "../player-nation";
import { isPlayerDirectedLandUnit } from "../player-land-orders";
import { applyCrisisDeployments } from "../crisis-deployment";
import { getMilitaryRoutingOwners, applyMilitaryStagingOrders } from "../military-access";
import type { WorldState } from "../world-state";
import type { UnitState } from "../unit";
import { getMoveMsPerRegion } from "../movement";
import type {
  MesoRegion,
  MesoRegionId,
} from "../../worldgen/meso-region";
import type { NationId } from "../../worldgen/nation";
import { buildWarAdjacency, isAtWar, type WarAdjacency } from "../war-state";
import {
  getBorderTargetsByNation,
  getMesoById,
  getNeighborsById,
  getOwnerByMesoId,
} from "../world-cache";
import type { SimulationInstrumentation } from "../instrumentation";
import {
  getNationFrontAllocations,
  getUnassignedLandUnitIds,
} from "../nation-front-allocations";
import { getFrontSide, getOpposingFrontSide } from "../land-fronts";
import {
  getOffensiveOperationForFront,
  type OffensiveOperation,
} from "../offensive-operations";
import { getRetreatPlans, type RetreatPlan } from "../retreat-plans";
import {
  getNationReserveState,
  getReserveTargetForUnit,
  type NationReserveState,
} from "../strategic-reserves";
import {
  getReorganizationPlans,
  getReorganizationTargetForUnit,
  type ReorganizationPlan,
} from "../reorganization";
import { getFrontlineAssignment, getFrontlineTargetForUnit, getOrderedFrontlineRegionIds } from "../frontline-coverage";
import type { CollapseAdvance } from "../collapse-advance";

const LAND_TARGET_REASSIGN_INTERVAL_TICKS = 10;
const SOFT_REASSIGN_MIN_TICKS = 10;
const MAX_SHARED_PATH_FIELDS = 256;

interface LandMovementGroup {
  nationId: NationId;
  units: UnitState[];
  controlledOnly?: boolean;
}

interface LandAiRuntime {
  accessVersion: number;
  lastAssignmentFastTick: number;
  territoryVersion: number;
  occupationVersion: number;
  buildingVersion: number;
  unitIdCounter: number;
  unitsReference: UnitState[] | null;
  landUnitCount: number;
  warsReference: WorldState["wars"] | null;
  warCount: number;
  frontAllocationMembershipVersion: number;
  frontlineCoverageMembershipVersion: number;
  offensiveOperationVersion: number;
  retreatPlanVersion: number;
  strategicReserveVersion: number;
  reorganizationVersion: number;
  collapseAdvanceVersion: number;
  amphibiousVersion: number;
  warAdjacency: WarAdjacency;
  player: PlayerNation | undefined;
  playerCommandRevision: number | undefined;
  movementGroups: LandMovementGroup[];
  unitsExpectedToHaveTarget: Set<UnitState["id"]>;
  forceReassignment: boolean;
  sharedPathFields: Map<string, SharedPathField>;
  pathFieldMapVersion: number;
  pathFieldTerritoryVersion: number;
  pathFieldOccupationVersion: number;
  pathFieldOccupationByMesoId: Map<MesoRegionId, NationId>;
  pathFieldBuildingVersion: number;
  pathFieldWarsReference: WorldState["wars"] | null;
  pathFieldWarCount: number;
}

interface SharedPathField {
  targetId: MesoRegionId;
  // Keep only next hops learned from actual searches, not a full distance field.
  nextHopByRegion: Map<MesoRegionId, MesoRegionId>;
  unreachableRegions: Set<MesoRegionId>;
}

interface SharedPathContext {
  nationId: NationId;
  pathMode: "owned" | "war";
  sharedPathFields: Map<string, SharedPathField>;
  mesoById: Map<MesoRegionId, MesoRegion>;
  /** Region connectivity for war-mode searches, used to reject unreachable targets instantly. */
  connectivity?: ConnectivityLabels;
  instrumentation?: SimulationInstrumentation;
}

const landAiRuntimeByWorld = new WeakMap<WorldState, LandAiRuntime>();

export function repositionUnits(world: WorldState, dtMs: number): void {
  // Painted weather slows marches only while this pass runs.
  setMovementWeather(world);
  try {
    repositionLandUnits(world, dtMs);
  } finally {
    setMovementWeather(null);
  }
}

function repositionLandUnits(world: WorldState, dtMs: number): void {
  if (world.units.length === 0 || world.mesoRegions.length === 0) {
    clearCampaignMarchMissions(world);
    return;
  }
  const landUnits = world.units.filter((unit) => unit.domain === "land");
  if (landUnits.length === 0) {
    clearCampaignMarchMissions(world);
    return;
  }
  applyMilitaryStagingOrders(world);
  const runtime = getLandAiRuntime(world);
  const player = getPlayerNation(world);
  const instrumentation = world.instrumentation;
  invalidateSharedPathFields(runtime, world, instrumentation);

  let expectedTargetWasCleared = false;
  if (runtime.unitsExpectedToHaveTarget.size > 0) {
    for (const unit of landUnits) {
      if (
        runtime.unitsExpectedToHaveTarget.has(unit.id) &&
        !unit.moveTargetId
      ) {
        expectedTargetWasCleared = true;
        break;
      }
    }
  }

  const territoryChanged = runtime.territoryVersion !== world.territoryVersion;
  const occupationChanged = runtime.occupationVersion !== world.occupation.version;
  const buildingChanged = runtime.buildingVersion !== world.buildingVersion;
  const unitsChanged =
    runtime.unitsReference !== world.units ||
    runtime.unitIdCounter !== world.unitIdCounter ||
    runtime.landUnitCount !== landUnits.length;
  const warsChanged =
    runtime.warsReference !== world.wars || runtime.warCount !== world.wars.length;
  const frontAllocationChanged =
    runtime.frontAllocationMembershipVersion !==
    world.frontAllocations.membershipVersion;
  const frontlineCoverageChanged = world.settings?.warCampaignEnabled &&
    runtime.frontlineCoverageMembershipVersion !== world.frontlineCoverage.membershipVersion;
  const offensiveOperationChanged =
    runtime.offensiveOperationVersion !== world.offensiveOperations.version;
  const retreatPlanChanged =
    runtime.retreatPlanVersion !== world.retreatPlans.version;
  const strategicReserveChanged =
    runtime.strategicReserveVersion !== world.strategicReserves.version;
  const reorganizationChanged =
    runtime.reorganizationVersion !== world.reorganization.version;
  const collapseAdvanceChanged =
    runtime.collapseAdvanceVersion !== world.collapseAdvances.version;
  const amphibiousChanged =
    runtime.amphibiousVersion !== world.amphibiousOperations.version;
  const periodicReassignmentDue =
    world.time.fastTick - runtime.lastAssignmentFastTick >=
    LAND_TARGET_REASSIGN_INTERVAL_TICKS;
  // Arrivals and invalidated orders alone only trigger a rebuild after a short cooldown.
  const softTriggerDue =
    world.time.fastTick - runtime.lastAssignmentFastTick >= SOFT_REASSIGN_MIN_TICKS;
  const shouldReassign =
    (softTriggerDue && (runtime.forceReassignment || expectedTargetWasCleared)) ||
    runtime.player !== player || runtime.playerCommandRevision !== player?.commandRevision ||
    territoryChanged ||
    occupationChanged ||
    buildingChanged ||
    unitsChanged ||
    warsChanged ||
    frontAllocationChanged ||
    frontlineCoverageChanged ||
    offensiveOperationChanged ||
    retreatPlanChanged ||
    strategicReserveChanged ||
    reorganizationChanged ||
    collapseAdvanceChanged ||
    amphibiousChanged ||
    periodicReassignmentDue;
  const mesoById = getMesoById(world);
  const neighborsById = getNeighborsById(world);
  const ownerByMesoId = getOwnerByMesoId(world);
  const previousLegs = captureCampaignMarchLegs(world, landUnits, shouldReassign);

  if (warsChanged) {
    runtime.warAdjacency = buildWarAdjacency(world.wars);
  }
  const warAdjacency = runtime.warAdjacency;
  const occupationByMesoId = world.occupation.mesoById;

  // region -> nations that currently have land units there (fast enemy blocking checks)
  const nationsWithLandUnitsByMesoId = new Map<MesoRegionId, Set<NationId>>();
  for (const unit of landUnits) {
    let set = nationsWithLandUnitsByMesoId.get(unit.regionId);
    if (!set) {
      set = new Set<NationId>();
      nationsWithLandUnitsByMesoId.set(unit.regionId, set);
    }
    set.add(unit.nationId);
  }
  if (shouldReassign) {
    const assignmentStartedAt = instrumentation ? performance.now() : 0;
    instrumentation?.incrementCounter("target.reassignments");
    rebuildLandAssignments(
      world,
      runtime,
      landUnits,
      mesoById,
      neighborsById,
      ownerByMesoId,
      occupationByMesoId,
      warAdjacency,
      instrumentation,
    );
    if (instrumentation) {
      instrumentation.recordDuration(
        "assignment.rebuild",
        performance.now() - assignmentStartedAt,
      );
    }
    updateAssignmentRuntimeSources(runtime, world, landUnits);
    runtime.player = player;
    runtime.playerCommandRevision = player?.commandRevision;
  }

  applyCrisisDeployments(world);
  applyMilitaryStagingOrders(world);
  discardChangedMarchMissions(world, landUnits, previousLegs);
  const movementStartedAt = instrumentation ? performance.now() : 0;
  const directed = player ? landUnits.filter((unit) => isPlayerDirectedLandUnit(player, unit) &&
    !isAmphibiousOwnedUnit(world, unit.id)) : [];
  for (const unit of directed) {
    const target = player?.landOrders.get(unit.id) ?? null;
    if (unit.moveTargetId !== target) {
      resetMovement(unit);
      unit.moveTargetId = target;
    }
  }
  const groups = player && directed.length ? [...runtime.movementGroups, { nationId: player.nationId, units: directed }] : runtime.movementGroups;
  for (const group of groups) {
    const isBlockedByEnemy = (toId: MesoRegionId): boolean => {
      const present = nationsWithLandUnitsByMesoId.get(toId);
      if (!present || present.size === 0) {
        return false;
      }
      for (const otherNationId of present) {
        if (otherNationId === group.nationId) {
          continue;
        }
        if (isAtWar(group.nationId, otherNationId, warAdjacency)) {
          return true;
        }
      }
      return false;
    };
    const orderInvalidated = progressNationUnits(
      group.nationId,
      group.units,
      dtMs,
      runtime.sharedPathFields,
      mesoById,
      neighborsById,
      getMilitaryRoutingOwners(world, group.nationId),
      occupationByMesoId,
      warAdjacency,
      isBlockedByEnemy,
      group.controlledOnly ?? false,
      instrumentation,
      previousLegs,
    );
    if (group.units === directed && player) {
      for (const unit of directed) {
        if (!unit.moveTargetId && player.landOrders.delete(unit.id)) player.commandRevision += 1;
      }
    }
    if (orderInvalidated) {
      runtime.forceReassignment = true;
    }
  }
  if (instrumentation) {
    instrumentation.recordDuration(
      "movement.progression",
      performance.now() - movementStartedAt,
    );
  }
}

function getLandAiRuntime(world: WorldState): LandAiRuntime {
  const existing = landAiRuntimeByWorld.get(world);
  if (existing) {
    return existing;
  }
  const created: LandAiRuntime = {
    accessVersion: -1,
    lastAssignmentFastTick: Number.NEGATIVE_INFINITY,
    territoryVersion: -1,
    occupationVersion: -1,
    buildingVersion: -1,
    unitIdCounter: -1,
    unitsReference: null,
    landUnitCount: -1,
    warsReference: null,
    warCount: -1,
    frontAllocationMembershipVersion: -1,
    frontlineCoverageMembershipVersion: -1,
    offensiveOperationVersion: -1,
    retreatPlanVersion: -1,
    strategicReserveVersion: -1,
    reorganizationVersion: -1,
    collapseAdvanceVersion: -1,
    amphibiousVersion: -1,
    warAdjacency: new Map(),
    player: undefined,
    playerCommandRevision: undefined,
    movementGroups: [],
    unitsExpectedToHaveTarget: new Set(),
    forceReassignment: true,
    sharedPathFields: new Map(),
    pathFieldMapVersion: -1,
    pathFieldTerritoryVersion: -1,
    pathFieldOccupationVersion: -1,
    pathFieldOccupationByMesoId: new Map(),
    pathFieldBuildingVersion: -1,
    pathFieldWarsReference: null,
    pathFieldWarCount: -1,
  };
  landAiRuntimeByWorld.set(world, created);
  return created;
}

function updateAssignmentRuntimeSources(
  runtime: LandAiRuntime,
  world: WorldState,
  landUnits: readonly UnitState[],
): void {
  runtime.lastAssignmentFastTick = world.time.fastTick;
  runtime.territoryVersion = world.territoryVersion;
  runtime.occupationVersion = world.occupation.version;
  runtime.buildingVersion = world.buildingVersion;
  runtime.unitIdCounter = world.unitIdCounter;
  runtime.unitsReference = world.units;
  runtime.landUnitCount = landUnits.length;
  runtime.warsReference = world.wars;
  runtime.warCount = world.wars.length;
  runtime.frontAllocationMembershipVersion =
    world.frontAllocations.membershipVersion;
  runtime.frontlineCoverageMembershipVersion = world.frontlineCoverage.membershipVersion;
  runtime.offensiveOperationVersion = world.offensiveOperations.version;
  runtime.retreatPlanVersion = world.retreatPlans.version;
  runtime.strategicReserveVersion = world.strategicReserves.version;
  runtime.reorganizationVersion = world.reorganization.version;
  runtime.collapseAdvanceVersion = world.collapseAdvances.version;
  runtime.amphibiousVersion = world.amphibiousOperations.version;
  runtime.forceReassignment = false;
}

function invalidateSharedPathFields(
  runtime: LandAiRuntime,
  world: WorldState,
  instrumentation?: SimulationInstrumentation,
): void {
  const mapChanged = runtime.pathFieldMapVersion !== world.mapVersion || runtime.accessVersion !== (world.militaryAccess?.version ?? 0);
  runtime.accessVersion = world.militaryAccess?.version ?? 0;
  const territoryChanged =
    runtime.pathFieldTerritoryVersion !== world.territoryVersion;
  const occupationChanged =
    runtime.pathFieldOccupationVersion !== world.occupation.version;
  const buildingChanged =
    runtime.pathFieldBuildingVersion !== world.buildingVersion;
  const warsChanged =
    runtime.pathFieldWarsReference !== world.wars ||
    runtime.pathFieldWarCount !== world.wars.length;

  if (mapChanged || territoryChanged || occupationChanged || buildingChanged || warsChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidations");
  }
  if (mapChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidation.map");
  }
  if (territoryChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidation.territory");
  }
  if (occupationChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidation.occupation");
  }
  if (buildingChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidation.building");
  }
  if (warsChanged) {
    instrumentation?.incrementCounter("pathfinding.shared.invalidation.wars");
  }

  if (occupationChanged) {
    // Occupation does not change graph passability. Only fields whose exact target
    // changed occupation need to be discarded.
    const changedOccupationTargets = new Set<MesoRegionId>();
    for (const [mesoId, occupier] of runtime.pathFieldOccupationByMesoId.entries()) {
      if (world.occupation.mesoById.get(mesoId) !== occupier) {
        changedOccupationTargets.add(mesoId);
      }
    }
    for (const [mesoId, occupier] of world.occupation.mesoById.entries()) {
      if (runtime.pathFieldOccupationByMesoId.get(mesoId) !== occupier) {
        changedOccupationTargets.add(mesoId);
      }
    }
    for (const [key, field] of runtime.sharedPathFields.entries()) {
      if (changedOccupationTargets.has(field.targetId)) {
        runtime.sharedPathFields.delete(key);
        instrumentation?.incrementCounter("pathfinding.shared.fieldsDiscarded");
      }
    }
    runtime.pathFieldOccupationVersion = world.occupation.version;
    runtime.pathFieldOccupationByMesoId = new Map(world.occupation.mesoById);
  }
  if (buildingChanged) {
    instrumentation?.incrementCounter(
      "pathfinding.shared.fieldsDiscarded",
      runtime.sharedPathFields.size,
    );
    runtime.sharedPathFields.clear();
    runtime.pathFieldBuildingVersion = world.buildingVersion;
  }

  if (mapChanged || territoryChanged || warsChanged) {
    instrumentation?.incrementCounter(
      "pathfinding.shared.fieldsDiscarded",
      runtime.sharedPathFields.size,
    );
    runtime.sharedPathFields.clear();
    runtime.pathFieldMapVersion = world.mapVersion;
    runtime.pathFieldTerritoryVersion = world.territoryVersion;
    runtime.pathFieldWarsReference = world.wars;
    runtime.pathFieldWarCount = world.wars.length;
  }
}

function rebuildLandAssignments(
  world: WorldState,
  runtime: LandAiRuntime,
  landUnits: UnitState[],
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
): void {
  const liberationTargetsByNationId = collectLiberationTargetsByNation(
    occupationByMesoId,
    ownerByMesoId,
    mesoById,
  );
  const intrusionTargetsByNationId = collectIntrusionTargetsByNation(
    landUnits,
    ownerByMesoId,
    mesoById,
    warAdjacency,
  );
  const occupationTargetsByNationId = collectOccupationTargetsByNation(
    world.mesoRegions,
    ownerByMesoId,
    occupationByMesoId,
    warAdjacency,
  );
  const borderByNationId = getBorderTargetsByNation(world);

  const nationById = new Map<NationId, WorldState["nations"][number]>();
  for (const nation of world.nations) {
    nationById.set(nation.id, nation);
    nation.unitRoles.defenseUnitIds = [];
    nation.unitRoles.occupationUnitIds = [];
  }

  const player = getPlayerNation(world);
  const unitsByNation = new Map<NationId, UnitState[]>();
  for (const unit of landUnits) {
    if (isPlayerDirectedLandUnit(player, unit) && !isAmphibiousOwnedUnit(world, unit.id)) continue;
    const list = unitsByNation.get(unit.nationId);
    if (list) {
      list.push(unit);
    } else {
      unitsByNation.set(unit.nationId, [unit]);
    }
  }

  const movementGroups: LandMovementGroup[] = [];
  const unitById = new Map([...unitsByNation.values()].flat().map((unit) => [unit.id, unit]));
  for (const [nationId, units] of unitsByNation.entries()) {
    const borderTargets = borderByNationId.get(nationId) ?? [];
    const intrusionTargets = intrusionTargetsByNationId.get(nationId) ?? [];
    const liberationTargets = liberationTargetsByNationId.get(nationId) ?? [];
    const occupationTargets = occupationTargetsByNationId.get(nationId) ?? [];
    const nation = nationById.get(nationId);
    const frontAllocations = getNationFrontAllocations(world, nationId);
    const retreatPlans = getRetreatPlans(world, nationId);
    const reorganizationPlans = getReorganizationPlans(world, nationId);
    const reserve = getNationReserveState(world, nationId);
    const reserveUnitIds = new Set(reserve?.unitIds ?? []);
    const reorganizationUnitIds = new Set(
      reorganizationPlans.map((plan) => plan.unitId),
    );
    const retreatUnitIds = new Set(
      retreatPlans.flatMap((retreat) => [
        ...retreat.rearguardUnitIds,
        ...retreat.retreatingUnitIds,
      ]),
    );
    const collapseAdvance = world.collapseAdvances.advanceByNationId.get(nationId);
    const collapseUnitIds = new Set(collapseAdvance?.unitIds ?? []);
    const amphibiousUnits = units.filter((unit) =>
      world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id) ||
      world.amphibiousOperations.operationByUnitId.get(unit.id)?.phase === "embarking" ||
      world.amphibiousOperations.operationByUnitId.get(unit.id)?.phase === "preparing"
    );
    if (amphibiousUnits.length > 0) {
      movementGroups.push({ nationId, units: amphibiousUnits, controlledOnly: true });
    }
    const normalNationUnits = units.filter(
      (unit) =>
        !retreatUnitIds.has(unit.id) &&
        !reserveUnitIds.has(unit.id) &&
        !reorganizationUnitIds.has(unit.id) &&
        !world.amphibiousOperations.operationByUnitId.has(unit.id) &&
        !world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id),
        // Collapse units are assigned as one concentrated movement group below.
    );
    for (const plan of reorganizationPlans) {
      const unit = unitById.get(plan.unitId);
      if (unit && unit.nationId === nationId) {
        movementGroups.push(
          buildReorganizationMovementGroup(
            world,
            plan,
            unit,
            nation,
            instrumentation,
          ),
        );
      }
    }
    if (reserve) {
      const reserveUnits = reserve.unitIds
        .map((unitId) => unitById.get(unitId))
        .filter(
          (unit): unit is UnitState =>
            !!unit &&
            unit.nationId === nationId &&
            !retreatUnitIds.has(unit.id) &&
            !reorganizationUnitIds.has(unit.id),
        );
      if (reserveUnits.length > 0) {
        movementGroups.push(
          buildReserveMovementGroup(
            world,
            reserve,
            reserveUnits,
            nation,
            instrumentation,
          ),
        );
      }
    }
    for (const retreat of retreatPlans) {
      const rearguardUnits = retreat.rearguardUnitIds
        .map((unitId) => unitById.get(unitId))
        .filter((unit): unit is UnitState => !!unit && unit.nationId === nationId);
      const withdrawingUnits = retreat.retreatingUnitIds
        .map((unitId) => unitById.get(unitId))
        .filter((unit): unit is UnitState => !!unit && unit.nationId === nationId);
      if (rearguardUnits.length > 0) {
        movementGroups.push(
          buildRetreatRearguardMovementGroup(
            world,
            retreat,
            rearguardUnits,
            intrusionTargets,
            liberationTargets,
            nation,
            mesoById,
            neighborsById,
            ownerByMesoId,
            occupationByMesoId,
            warAdjacency,
            instrumentation,
          ),
        );
      }
      if (withdrawingUnits.length > 0) {
        movementGroups.push(
          buildRetreatMovementGroup(
            world,
            retreat,
            withdrawingUnits,
            nation,
            instrumentation,
          ),
        );
      }
    }
    if (frontAllocations.length === 0) {
      if (normalNationUnits.length > 0) {
        movementGroups.push(
          buildLandMovementGroup(
            nationId,
            normalNationUnits,
            intrusionTargets,
            liberationTargets,
            borderTargets,
            occupationTargets,
            nation,
            mesoById,
            neighborsById,
            ownerByMesoId,
            occupationByMesoId,
            warAdjacency,
            instrumentation,
          ),
        );
      }
      continue;
    }

    for (const allocation of frontAllocations) {
      const front = world.landFronts.operationalSectorsById.get(allocation.frontId);
      if (!front) {
        continue;
      }
      const friendlySide = getFrontSide(front, nationId);
      const enemySide = getOpposingFrontSide(front, nationId);
      if (!friendlySide || !enemySide) {
        continue;
      }
      const allocatedUnits = allocation.unitIds
        .map((unitId) => unitById.get(unitId))
        .filter(
          (unit): unit is UnitState =>
            !!unit &&
            unit.nationId === nationId &&
            !retreatUnitIds.has(unit.id) &&
            !reserveUnitIds.has(unit.id) &&
            !reorganizationUnitIds.has(unit.id),
        );
      if (allocatedUnits.length === 0) {
        continue;
      }
      const operation = getOffensiveOperationForFront(
        world,
        allocation.frontId,
        nationId,
      );
      const activeOperation =
        operation && operation.phase !== "recovering" ? operation : undefined;
      const operationUnitIds = new Set(activeOperation?.assignedUnitIds ?? []);
      const normalFrontUnits = allocatedUnits.filter(
        (unit) => !operationUnitIds.has(unit.id) && !collapseUnitIds.has(unit.id),
      );
      const coverageUnits = normalFrontUnits.filter((unit) =>
        getFrontlineAssignment(world, unit.id)?.sectorId === allocation.frontId,
      );
      const localFrontUnits = normalFrontUnits.filter((unit) =>
        !getFrontlineAssignment(world, unit.id),
      );
      const operationUnits = activeOperation
        ? allocatedUnits.filter((unit) => operationUnitIds.has(unit.id))
        : [];
      const operationTargetIds = new Set(
        activeOperation
          ? [
              activeOperation.primaryTargetRegionId,
              ...activeOperation.supportingTargetRegionIds,
            ]
          : [],
      );
      const friendlyScope = new Set(friendlySide.influenceRegionIds);
      const frontScope = new Set([
        ...friendlySide.influenceRegionIds,
        ...enemySide.influenceRegionIds,
      ]);
      const enemyScope = new Set(enemySide.influenceRegionIds);
      if (coverageUnits.length > 0) {
        movementGroups.push(
          buildFrontlineCoverageMovementGroup(world, coverageUnits, nation, instrumentation),
        );
      }
      if (localFrontUnits.length > 0) {
        movementGroups.push(
          buildLandMovementGroup(
            nationId,
            localFrontUnits,
            intrusionTargets.filter((id) => frontScope.has(id)),
            liberationTargets.filter((id) => frontScope.has(id)),
            friendlySide.borderRegionIds,
            occupationTargets.filter(
              (id) => enemyScope.has(id) && !operationTargetIds.has(id),
            ),
            nation,
            mesoById,
            neighborsById,
            ownerByMesoId,
            occupationByMesoId,
            warAdjacency,
            instrumentation,
            friendlyScope,
          ),
        );
      }
      if (activeOperation && operationUnits.length > 0) {
        movementGroups.push(
          buildOperationMovementGroup(
            world,
            activeOperation,
            operationUnits,
            nation,
            instrumentation,
          ),
        );
      }
    }

    if (collapseAdvance) {
      const collapseUnits = collapseAdvance.unitIds
        .map((unitId) => unitById.get(unitId))
        .filter((unit): unit is UnitState => !!unit && unit.nationId === nationId && !retreatUnitIds.has(unit.id) && !reserveUnitIds.has(unit.id) && !reorganizationUnitIds.has(unit.id));
      if (collapseUnits.length > 0) movementGroups.push(buildCollapseAdvanceMovementGroup(world, collapseAdvance, collapseUnits, nation, instrumentation));
    }

    const unassignedUnits = getUnassignedLandUnitIds(world, nationId)
      .map((unitId) => unitById.get(unitId))
      .filter(
        (unit): unit is UnitState =>
          !!unit &&
          unit.nationId === nationId &&
          !retreatUnitIds.has(unit.id) &&
          !reserveUnitIds.has(unit.id) &&
          !reorganizationUnitIds.has(unit.id) &&
          !world.amphibiousOperations.operationByUnitId.has(unit.id) &&
          !world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id),
      );
    clearUnitMovement(unassignedUnits);
  }

  runtime.movementGroups = movementGroups;
  const unitsExpectedToHaveTarget = new Set<UnitState["id"]>();
  for (const group of movementGroups) {
    for (const unit of group.units) {
      if (unit.moveTargetId) {
        unitsExpectedToHaveTarget.add(unit.id);
      }
    }
  }
  runtime.unitsExpectedToHaveTarget = unitsExpectedToHaveTarget;
}

function buildFrontlineCoverageMovementGroup(
  world: WorldState,
  units: UnitState[],
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  let assignments = 0;
  let switches = 0;
  let reusedTargets = 0;
  for (const unit of units.sort(compareUnitIds)) {
    const targetId = getFrontlineTargetForUnit(world, unit.id);
    if (!targetId) continue;
    if (unit.moveTargetId === targetId) {
      reusedTargets += 1;
      continue;
    }
    if (unit.moveTargetId) switches += 1;
    unit.moveTargetId = targetId;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    assignments += 1;
  }
  nation?.unitRoles.defenseUnitIds.push(...units.map((unit) => unit.id));
  instrumentation?.incrementCounter("frontlineCoverage.targetAssignments", assignments);
  instrumentation?.incrementCounter("frontlineCoverage.assignmentSwitches", switches);
  instrumentation?.incrementCounter("movement.reusedTargets", reusedTargets);
  instrumentation?.incrementCounter(
    "movement.avoidedRepositionUpdates",
    reusedTargets,
  );
  return { nationId: units[0]?.nationId ?? nation?.id as NationId, units, controlledOnly: true };
}

function buildReorganizationMovementGroup(
  world: WorldState,
  plan: ReorganizationPlan,
  unit: UnitState,
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const startedAt = instrumentation ? performance.now() : 0;
  const targetId = getReorganizationTargetForUnit(world, unit.id);
  let assignmentCount = 0;
  let switchCount = 0;
  let reusedTargets = 0;
  if (plan.phase === "moving-to-rear" && targetId) {
    if (unit.moveTargetId !== targetId) {
      if (unit.moveTargetId) switchCount += 1;
      unit.moveTargetId = targetId;
      unit.moveFromId = null;
      unit.moveToId = null;
      unit.moveProgressMs = 0;
      assignmentCount += 1;
    } else {
      reusedTargets += 1;
    }
  } else if (unit.moveTargetId || unit.moveToId || unit.moveFromId) {
    if (unit.moveTargetId) switchCount += 1;
    clearUnitMovement([unit]);
  }
  nation?.unitRoles.defenseUnitIds.push(unit.id);
  instrumentation?.incrementCounter(
    "reorganization.targetAssignments",
    assignmentCount,
  );
  instrumentation?.incrementCounter(
    "reorganization.unitTargetSwitches",
    switchCount,
  );
  instrumentation?.incrementCounter("movement.reusedTargets", reusedTargets);
  instrumentation?.incrementCounter(
    "movement.avoidedRepositionUpdates",
    reusedTargets,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "reorganization.targetAssignment",
      performance.now() - startedAt,
    );
  }
  return { nationId: plan.nationId, units: [unit], controlledOnly: true };
}

function buildReserveMovementGroup(
  world: WorldState,
  reserve: NationReserveState,
  units: UnitState[],
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const startedAt = instrumentation ? performance.now() : 0;
  const orderedUnits = [...units].sort(compareUnitIds);
  let assignmentCount = 0;
  let switchCount = 0;
  let reusedTargets = 0;
  for (const unit of orderedUnits) {
    const targetId = getReserveTargetForUnit(reserve, unit.id);
    if (!targetId) {
      if (unit.moveTargetId) switchCount += 1;
      unit.moveTargetId = null;
      unit.moveFromId = null;
      unit.moveToId = null;
      unit.moveProgressMs = 0;
      continue;
    }
    if (unit.moveTargetId === targetId) {
      reusedTargets += 1;
      continue;
    }
    if (unit.moveTargetId) switchCount += 1;
    unit.moveTargetId = targetId;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    assignmentCount += 1;
  }
  nation?.unitRoles.defenseUnitIds.push(...orderedUnits.map((unit) => unit.id));
  instrumentation?.incrementCounter(
    "strategicReserve.targetAssignments",
    assignmentCount,
  );
  instrumentation?.incrementCounter(
    "strategicReserve.unitTargetSwitches",
    switchCount,
  );
  instrumentation?.incrementCounter("movement.reusedTargets", reusedTargets);
  instrumentation?.incrementCounter(
    "movement.avoidedRepositionUpdates",
    reusedTargets,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "strategicReserve.targetAssignment",
      performance.now() - startedAt,
    );
  }
  return {
    nationId: reserve.nationId,
    units: orderedUnits,
    controlledOnly: true,
  };
}

function buildLandMovementGroup(
  nationId: NationId,
  units: UnitState[],
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  borderTargets: MesoRegionId[],
  occupationTargets: MesoRegionId[],
  nation: WorldState["nations"][number] | undefined,
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
  defenseRegionScope?: ReadonlySet<MesoRegionId>,
): LandMovementGroup {
  const orderedUnits = [...units].sort((a, b) => a.id.localeCompare(b.id));
  const defenseCount = determineDefenseUnitCount(
    orderedUnits.length,
    intrusionTargets.length,
    liberationTargets.length,
    occupationTargets.length,
  );
  const defenseUnits = orderedUnits.slice(0, defenseCount);
  const occupationUnits = orderedUnits.slice(defenseCount);
  if (nation) {
    nation.unitRoles.defenseUnitIds.push(...defenseUnits.map((unit) => unit.id));
    nation.unitRoles.occupationUnitIds.push(
      ...occupationUnits.map((unit) => unit.id),
    );
  }
  return {
    nationId,
    units: assignNationTargets(
      nationId,
      defenseUnits,
      occupationUnits,
      intrusionTargets,
      liberationTargets,
      borderTargets,
      occupationTargets,
      mesoById,
      neighborsById,
      ownerByMesoId,
      occupationByMesoId,
      warAdjacency,
      instrumentation,
      defenseRegionScope,
    ),
  };
}

function buildOperationMovementGroup(
  world: WorldState,
  operation: OffensiveOperation,
  units: UnitState[],
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const startedAt = instrumentation ? performance.now() : 0;
  let assignmentCount = 0;
  let switchCount = 0;
  let reusedTargets = 0;
  const orderedUnits = [...units].sort((a, b) => a.id.localeCompare(b.id));
  for (const unit of orderedUnits) {
    const targetId =
      operation.phase === "preparing"
        ? (operation.approachRegionByUnitId.get(unit.id) ?? operation.stagingRegionId)
        : (operation.unitTargetRegionIds.get(unit.id) ??
          operation.primaryTargetRegionId);
    if (unit.moveTargetId === targetId) {
      reusedTargets += 1;
      continue;
    }
    if (unit.moveTargetId) {
      switchCount += 1;
    }
    unit.moveTargetId = targetId;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    assignmentCount += 1;
  }
  if (operation.phase === "preparing") {
    nation?.unitRoles.defenseUnitIds.push(...orderedUnits.map((unit) => unit.id));
  } else {
    nation?.unitRoles.occupationUnitIds.push(...orderedUnits.map((unit) => unit.id));
  }
  world.offensiveOperations.unitTargetSwitchCount += switchCount;
  instrumentation?.incrementCounter(
    "offensiveOperation.targetAssignments",
    assignmentCount,
  );
  instrumentation?.incrementCounter(
    "offensiveOperation.unitTargetSwitches",
    switchCount,
  );
  instrumentation?.incrementCounter("movement.reusedTargets", reusedTargets);
  instrumentation?.incrementCounter(
    "movement.avoidedRepositionUpdates",
    reusedTargets,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "offensiveOperation.targetAssignment",
      performance.now() - startedAt,
    );
  }
  return { nationId: operation.nationId, units: orderedUnits };
}

function buildCollapseAdvanceMovementGroup(
  world: WorldState,
  advance: CollapseAdvance,
  units: UnitState[],
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const startedAt = instrumentation ? performance.now() : 0;
  let assignments = 0;
  let switches = 0;
  const ordered = [...units].sort(compareUnitIds);
  for (const unit of ordered) {
    if (unit.moveTargetId === advance.currentTargetRegionId) continue;
    if (unit.moveTargetId) switches += 1;
    unit.moveTargetId = advance.currentTargetRegionId;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    assignments += 1;
  }
  nation?.unitRoles.occupationUnitIds.push(...ordered.map((unit) => unit.id));
  instrumentation?.incrementCounter("collapseAdvance.targetAssignments", assignments);
  instrumentation?.incrementCounter("collapseAdvance.unitTargetSwitches", switches);
  if (instrumentation) instrumentation.recordDuration("collapseAdvance.targetAssignment", performance.now() - startedAt);
  return { nationId: advance.nationId, units: ordered };
}

function buildRetreatRearguardMovementGroup(
  world: WorldState,
  retreat: RetreatPlan,
  units: UnitState[],
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  nation: WorldState["nations"][number] | undefined,
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const front = world.landFronts.operationalSectorsById.get(retreat.frontId);
  const friendlySide = front ? getFrontSide(front, retreat.nationId) : undefined;
  const enemySide = front ? getOpposingFrontSide(front, retreat.nationId) : undefined;
  if (!friendlySide || !enemySide) {
    clearUnitMovement(units);
    nation?.unitRoles.defenseUnitIds.push(...units.map((unit) => unit.id));
    return { nationId: retreat.nationId, units: [...units].sort(compareUnitIds) };
  }
  const line = getOrderedFrontlineRegionIds(world, retreat.frontId, retreat.nationId);
  if (line.length > 0) {
    const orderedUnits = [...units].sort(compareUnitIds);
    for (let index = 0; index < orderedUnits.length; index += 1) {
      const positionIndex = orderedUnits.length === 1
        ? Math.floor((line.length - 1) / 2)
        : Math.round(index * (line.length - 1) / (orderedUnits.length - 1));
      const targetId = line[positionIndex];
      const unit = orderedUnits[index];
      if (targetId && unit.moveTargetId !== targetId) {
        unit.moveTargetId = targetId;
        unit.moveFromId = null;
        unit.moveToId = null;
        unit.moveProgressMs = 0;
      }
    }
    nation?.unitRoles.defenseUnitIds.push(...orderedUnits.map((unit) => unit.id));
    return { nationId: retreat.nationId, units: orderedUnits, controlledOnly: true };
  }
  const frontScope = new Set([
    ...friendlySide.influenceRegionIds,
    ...enemySide.influenceRegionIds,
  ]);
  return buildLandMovementGroup(
    retreat.nationId,
    units,
    intrusionTargets.filter((id) => frontScope.has(id)),
    liberationTargets.filter((id) => frontScope.has(id)),
    friendlySide.borderRegionIds,
    [],
    nation,
    mesoById,
    neighborsById,
    ownerByMesoId,
    occupationByMesoId,
    warAdjacency,
    instrumentation,
    new Set(friendlySide.influenceRegionIds),
  );
}

function buildRetreatMovementGroup(
  world: WorldState,
  retreat: RetreatPlan,
  units: UnitState[],
  nation: WorldState["nations"][number] | undefined,
  instrumentation?: SimulationInstrumentation,
): LandMovementGroup {
  const startedAt = instrumentation ? performance.now() : 0;
  const orderedUnits = [...units].sort(compareUnitIds);
  let assignmentCount = 0;
  let switchCount = 0;
  let reusedTargets = 0;
  for (const unit of orderedUnits) {
    const targetId =
      retreat.unitTargetRegionIds.get(unit.id) ?? retreat.fallbackRegionIds[0];
    if (!targetId || unit.moveTargetId === targetId) {
      if (targetId) {
        reusedTargets += 1;
      }
      continue;
    }
    if (unit.moveTargetId) {
      switchCount += 1;
    }
    unit.moveTargetId = targetId;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    assignmentCount += 1;
  }
  nation?.unitRoles.defenseUnitIds.push(...orderedUnits.map((unit) => unit.id));
  world.retreatPlans.targetAssignmentCount += assignmentCount;
  world.retreatPlans.unitTargetSwitchCount += switchCount;
  instrumentation?.incrementCounter("retreat.targetAssignments", assignmentCount);
  instrumentation?.incrementCounter("retreat.unitTargetSwitches", switchCount);
  instrumentation?.incrementCounter("movement.reusedTargets", reusedTargets);
  instrumentation?.incrementCounter(
    "movement.avoidedRepositionUpdates",
    reusedTargets,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "retreat.targetAssignment",
      performance.now() - startedAt,
    );
  }
  return {
    nationId: retreat.nationId,
    units: orderedUnits,
    controlledOnly: true,
  };
}

function compareUnitIds(a: UnitState, b: UnitState): number {
  return a.id.localeCompare(b.id);
}

function assignNationTargets(
  nationId: NationId,
  defenseUnits: UnitState[],
  occupationUnits: UnitState[],
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  borderTargets: MesoRegionId[],
  occupationTargets: MesoRegionId[],
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
  defenseRegionScope?: ReadonlySet<MesoRegionId>,
): UnitState[] {
  const defenseStartedAt = instrumentation ? performance.now() : 0;
  assignDefenseTargets(
    defenseUnits,
    nationId,
    intrusionTargets,
    liberationTargets,
    borderTargets,
    mesoById,
    neighborsById,
    ownerByMesoId,
    occupationByMesoId,
    warAdjacency,
    instrumentation,
    defenseRegionScope,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "assignment.defense",
      performance.now() - defenseStartedAt,
    );
  }

  const attackStartedAt = instrumentation ? performance.now() : 0;
  assignOccupationTargets(
    occupationUnits,
    nationId,
    occupationTargets,
    mesoById,
    neighborsById,
    ownerByMesoId,
    warAdjacency,
    instrumentation,
  );
  if (instrumentation) {
    instrumentation.recordDuration(
      "assignment.attack",
      performance.now() - attackStartedAt,
    );
  }

  return [...defenseUnits, ...occupationUnits].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
}

/** Lazily labels the connected components of regions a nation may enter in war mode. */
class ConnectivityLabels {
  private readonly labels = new Map<MesoRegionId, number>();
  private nextLabel = 0;

  constructor(
    private readonly isAllowed: (id: MesoRegionId) => boolean,
    private readonly neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ) {}

  /**
   * Returns the component label of an enterable region, or -1 when the region cannot be entered.
   *
   * @param id Region to label.
   */
  labelOf(id: MesoRegionId): number {
    const known = this.labels.get(id);
    if (known !== undefined) return known;
    if (!this.isAllowed(id)) return -1;
    const label = this.nextLabel;
    this.nextLabel += 1;
    this.labels.set(id, label);
    const queue: MesoRegionId[] = [id];
    for (let head = 0; head < queue.length; head += 1) {
      for (const neighbor of this.neighborsById.get(queue[head]) ?? []) {
        if (this.labels.has(neighbor) || !this.isAllowed(neighbor)) continue;
        this.labels.set(neighbor, label);
        queue.push(neighbor);
      }
    }
    return label;
  }
}

type ConnectivityByNation = Map<NationId, ConnectivityLabels>;
const connectivityByOwnerMap = new WeakMap<object, WeakMap<object, ConnectivityByNation>>();

function getWarConnectivity(
  nationId: NationId,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
): ConnectivityLabels {
  let byWar = connectivityByOwnerMap.get(ownerByMesoId);
  if (!byWar) {
    byWar = new WeakMap();
    connectivityByOwnerMap.set(ownerByMesoId, byWar);
  }
  let byNation = byWar.get(warAdjacency);
  if (!byNation) {
    byNation = new Map();
    byWar.set(warAdjacency, byNation);
  }
  let labels = byNation.get(nationId);
  if (!labels) {
    labels = new ConnectivityLabels(
      (id) => isPassableForNation(id, nationId, mesoById, ownerByMesoId, warAdjacency),
      neighborsById,
    );
    byNation.set(nationId, labels);
  }
  return labels;
}

function progressNationUnits(
  nationId: NationId,
  orderedUnits: UnitState[],
  dtMs: number,
  sharedPathFields: Map<string, SharedPathField>,
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  isBlockedByEnemy: (toId: MesoRegionId) => boolean,
  controlledOnly: boolean,
  instrumentation?: SimulationInstrumentation,
  previousLegs?: Map<UnitState["id"], MovementLeg>,
): boolean {
  let orderInvalidated = false;
  for (const unit of orderedUnits) {
    const useWarPath =
      !controlledOnly &&
      shouldUseWarPath(
        unit,
        nationId,
        ownerByMesoId,
        occupationByMesoId,
        mesoById,
        warAdjacency,
      );
    orderInvalidated =
      moveUnitTowardTarget(
        unit,
        dtMs,
        neighborsById,
        (id) =>
          useWarPath
            ? isPassableForNation(id, nationId, mesoById, ownerByMesoId, warAdjacency)
            : controlledOnly
              ? isControlledPassable(
                  id,
                  nationId,
                  mesoById,
                  ownerByMesoId,
                  occupationByMesoId,
                )
              : isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
        isBlockedByEnemy,
        {
          nationId,
          pathMode: useWarPath ? "war" : "owned",
          sharedPathFields,
          mesoById,
          connectivity: useWarPath
            ? getWarConnectivity(nationId, ownerByMesoId, warAdjacency, mesoById, neighborsById)
            : undefined,
          instrumentation,
        },
        previousLegs?.get(unit.id),
      ) || orderInvalidated;
  }
  return orderInvalidated;
}

function moveUnitTowardTarget(
  unit: UnitState,
  dtMs: number,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  isBlockedByEnemy: (toId: MesoRegionId) => boolean,
  pathContext?: SharedPathContext,
  previousLeg?: MovementLeg,
): boolean {
  if (!unit.moveTargetId || unit.regionId === unit.moveTargetId) {
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    return false;
  }

  if (!isAllowed(unit.regionId)) {
    unit.moveTargetId = null;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    return true;
  }

  unit.moveProgressMs += dtMs * getMovementWeatherFactor(unit.moveToId ?? unit.regionId);
  if (!ensureMoveLeg(unit, neighborsById, isAllowed, pathContext)) {
    unit.moveTargetId = null;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
    return true;
  }

  const moveMsPerRegion = getMoveMsPerRegion(unit);
  const progress = retainedRetargetProgress(unit, previousLeg, dtMs);
  if (progress > unit.moveProgressMs) {
    pathContext?.instrumentation?.incrementCounter("movement.retainedRetargetProgressMs", progress - unit.moveProgressMs);
    unit.moveProgressMs = progress;
  }
  while (unit.moveProgressMs >= moveMsPerRegion) {
    const nextId = unit.moveToId ?? unit.regionId;
    unit.moveProgressMs -= moveMsPerRegion;
    const previousId = unit.regionId;
    unit.regionId = nextId;

    if (nextId !== previousId && isBlockedByEnemy(nextId)) {
      unit.regionId = previousId;
      unit.moveProgressMs = 0;
      return false;
    }
    if (nextId !== previousId) {
      pathContext?.instrumentation?.incrementCounter("movement.regionArrivals");
    }
    if (unit.regionId === unit.moveTargetId) {
      unit.moveFromId = null;
      unit.moveToId = null;
      unit.moveProgressMs = 0;
      return false;
    }

    unit.moveFromId = null;
    unit.moveToId = null;
    if (!ensureMoveLeg(unit, neighborsById, isAllowed, pathContext)) {
      unit.moveTargetId = null;
      unit.moveFromId = null;
      unit.moveToId = null;
      unit.moveProgressMs = 0;
      return true;
    }
  }
  return false;
}

/** Scratch buffers reused by every nearest-target search to avoid per-search allocation. */
const nearestSearchQueue: MesoRegionId[] = [];
const nearestSearchVisited = new Set<MesoRegionId>();

function findNearestTarget(
  startId: MesoRegionId,
  targetSet: Set<MesoRegionId>,
  assignedTargets: Set<MesoRegionId>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  instrumentation?: SimulationInstrumentation,
  unreachableRegions?: Set<MesoRegionId>,
): MesoRegionId | null {
  const startedAt = instrumentation ? performance.now() : 0;
  if (unreachableRegions?.has(startId)) {
    recordPathfindingSearch(instrumentation, startedAt, 0, false);
    return null;
  }
  if (!isAllowed(startId)) {
    recordPathfindingSearch(instrumentation, startedAt, 0, false);
    return null;
  }
  if (targetSet.has(startId) && !assignedTargets.has(startId)) {
    recordPathfindingSearch(instrumentation, startedAt, 1, true);
    return startId;
  }

  const queue = nearestSearchQueue;
  const visited = nearestSearchVisited;
  queue.length = 0;
  visited.clear();
  queue.push(startId);
  visited.add(startId);
  let head = 0;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const neighbors = neighborsById.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (visited.has(neighbor)) {
        continue;
      }
      if (!isAllowed(neighbor)) {
        continue;
      }
      if (targetSet.has(neighbor) && !assignedTargets.has(neighbor)) {
        recordPathfindingSearch(instrumentation, startedAt, visited.size + 1, true);
        return neighbor;
      }
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }

  recordPathfindingSearch(instrumentation, startedAt, visited.size, false);
  // A failed search proves no free target is reachable from anywhere it visited.
  if (unreachableRegions) {
    for (const id of visited) unreachableRegions.add(id);
  }
  return null;
}

function findNextStep(
  startId: MesoRegionId,
  targetId: MesoRegionId,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
): MesoRegionId | null {
  const queue: MesoRegionId[] = [startId];
  const previous = new Map<MesoRegionId, MesoRegionId | null>();
  previous.set(startId, null);
  let head = 0;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const neighbors = neighborsById.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (previous.has(neighbor)) {
        continue;
      }
      if (!isAllowed(neighbor)) {
        continue;
      }
      previous.set(neighbor, current);
      if (neighbor === targetId) {
        return resolveFirstStep(startId, targetId, previous);
      }
      queue.push(neighbor);
    }
  }

  return null;
}

function findSharedNextStep(
  startId: MesoRegionId,
  targetId: MesoRegionId,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  context: SharedPathContext,
): MesoRegionId | null {
  const instrumentation = context.instrumentation;
  instrumentation?.incrementCounter("pathfinding.shared.requests");
  const key = `${context.nationId}:${context.pathMode}:${targetId}`;
  let field = context.sharedPathFields.get(key);

  const cachedNextStep = field?.nextHopByRegion.get(startId);
  const cachedUnreachable = field?.unreachableRegions.has(startId) ?? false;
  if (field && cachedNextStep && isAllowed(cachedNextStep)) {
    instrumentation?.incrementCounter("pathfinding.shared.hits");
    context.sharedPathFields.delete(key);
    context.sharedPathFields.set(key, field);
    return cachedNextStep;
  }
  if (field && cachedUnreachable) {
    instrumentation?.incrementCounter("pathfinding.shared.hits");
    context.sharedPathFields.delete(key);
    context.sharedPathFields.set(key, field);
    return null;
  }
  instrumentation?.incrementCounter("pathfinding.shared.misses");
  if (context.connectivity && startId !== targetId) {
    const startLabel = context.connectivity.labelOf(startId);
    const targetLabel = context.connectivity.labelOf(targetId);
    if (startLabel >= 0 && targetLabel >= 0 && startLabel !== targetLabel) {
      // Different components of enterable land: no search can succeed.
      return null;
    }
  }
  if (field && cachedNextStep) {
    field.nextHopByRegion.delete(startId);
  }
  if (!field) {
    field = {
      targetId,
      nextHopByRegion: new Map(),
      unreachableRegions: new Set(),
    };
    context.sharedPathFields.set(key, field);
    instrumentation?.incrementCounter("pathfinding.shared.fieldsCreated");
  }

  const nextStep = findNextStepAndPopulateCache(
    startId,
    targetId,
    neighborsById,
    isAllowed,
    field,
    instrumentation,
    context.mesoById,
  );
  context.sharedPathFields.delete(key);
  context.sharedPathFields.set(key, field);
  if (context.sharedPathFields.size > MAX_SHARED_PATH_FIELDS) {
    const oldestKey = context.sharedPathFields.keys().next().value;
    if (oldestKey) {
      context.sharedPathFields.delete(oldestKey);
    }
  }
  return nextStep;
}

/** Scratch buffers reused by every path search to avoid per-search allocation. */
const searchBestCost = new Map<MesoRegionId, number>();
const searchPrevious = new Map<MesoRegionId, MesoRegionId | null>();
const searchClosed = new Set<MesoRegionId>();
const searchHeapIds: MesoRegionId[] = [];
const searchHeapKeys: number[] = [];

/** Longest centre-to-centre distance between neighbouring regions, per region table. */
const maxStepLengthByMesoTable = new WeakMap<Map<MesoRegionId, MesoRegion>, number>();

function getMaxStepLength(mesoById: Map<MesoRegionId, MesoRegion>): number {
  let longest = maxStepLengthByMesoTable.get(mesoById);
  if (longest === undefined) {
    longest = 1e-6;
    for (const region of mesoById.values()) {
      for (const neighbor of region.neighbors) {
        const other = mesoById.get(neighbor.id);
        if (!other) continue;
        longest = Math.max(longest, Math.hypot(region.center.x - other.center.x, region.center.y - other.center.y));
      }
    }
    maxStepLengthByMesoTable.set(mesoById, longest);
  }
  return longest;
}

/**
 * A* over hop count with a straight-line lower bound, so marches across a continent explore a
 * corridor instead of a disc. Caches the hop of every region on the found path.
 */
function findNextStepAndPopulateCache(
  startId: MesoRegionId,
  targetId: MesoRegionId,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  field: SharedPathField,
  instrumentation: SimulationInstrumentation | undefined,
  mesoById: Map<MesoRegionId, MesoRegion>,
): MesoRegionId | null {
  const startedAt = instrumentation ? performance.now() : 0;
  const target = mesoById.get(targetId);
  const stepLength = getMaxStepLength(mesoById);
  const targetX = target?.center.x ?? 0;
  const targetY = target?.center.y ?? 0;
  const heuristic = (id: MesoRegionId): number => {
    const region = mesoById.get(id);
    if (!region || !target) return 0;
    const dx = region.center.x - targetX;
    const dy = region.center.y - targetY;
    return Math.sqrt(dx * dx + dy * dy) / stepLength;
  };
  const bestCost = searchBestCost;
  const previous = searchPrevious;
  const closed = searchClosed;
  const heapIds = searchHeapIds;
  const heapKeys = searchHeapKeys;
  bestCost.clear();
  previous.clear();
  closed.clear();
  heapIds.length = 0;
  heapKeys.length = 0;
  bestCost.set(startId, 0);
  previous.set(startId, null);
  // Binary min-heap ordered by estimated total cost, preferring deeper nodes on ties.
  heapIds.push(startId);
  heapKeys.push(heuristic(startId) * 4096);
  const push = (id: MesoRegionId, key: number): void => {
    let index = heapIds.length;
    heapIds.push(id);
    heapKeys.push(key);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (heapKeys[parent] <= key) break;
      heapIds[index] = heapIds[parent];
      heapKeys[index] = heapKeys[parent];
      index = parent;
    }
    heapIds[index] = id;
    heapKeys[index] = key;
  };
  const pop = (): MesoRegionId => {
    const top = heapIds[0];
    const lastId = heapIds.pop() as MesoRegionId;
    const lastKey = heapKeys.pop() as number;
    if (heapIds.length > 0) {
      let index = 0;
      const half = heapIds.length >> 1;
      while (index < half) {
        let child = 2 * index + 1;
        if (child + 1 < heapIds.length && heapKeys[child + 1] < heapKeys[child]) child += 1;
        if (heapKeys[child] >= lastKey) break;
        heapIds[index] = heapIds[child];
        heapKeys[index] = heapKeys[child];
        index = child;
      }
      heapIds[index] = lastId;
      heapKeys[index] = lastKey;
    }
    return top;
  };
  while (heapIds.length > 0) {
    const current = pop();
    if (closed.has(current)) continue;
    closed.add(current);
    // Joining an already-cached route to the target saves expanding the rest of it.
    const joinsCachedRoute = current !== targetId && current !== startId && field.nextHopByRegion.has(current);
    if (current === targetId || joinsCachedRoute) {
      const path: MesoRegionId[] = [current];
      let pathNode: MesoRegionId | null = previous.get(current) ?? null;
      while (pathNode) {
        path.push(pathNode);
        pathNode = previous.get(pathNode) ?? null;
      }
      path.reverse();
      for (let i = 0; i < path.length - 1; i += 1) {
        field.nextHopByRegion.set(path[i], path[i + 1]);
      }
      instrumentation?.incrementCounter(
        "pathfinding.shared.entriesBuilt",
        Math.max(0, path.length - 1),
      );
      recordPathfindingSearch(instrumentation, startedAt, closed.size, true);
      return path[1] ?? null;
    }
    const cost = (bestCost.get(current) ?? 0) + 1;
    for (const neighbor of neighborsById.get(current) ?? []) {
      if (closed.has(neighbor) || !isAllowed(neighbor)) continue;
      const known = bestCost.get(neighbor);
      if (known !== undefined && known <= cost) continue;
      bestCost.set(neighbor, cost);
      previous.set(neighbor, current);
      push(neighbor, (cost + heuristic(neighbor)) * 4096 - Math.min(cost, 4095));
    }
  }
  // An exhausted search proves the target is unreachable from every region it visited.
  for (const visitedId of closed) field.unreachableRegions.add(visitedId);
  field.unreachableRegions.add(startId);
  recordPathfindingSearch(instrumentation, startedAt, closed.size, false);
  return null;
}

function recordPathfindingSearch(
  instrumentation: SimulationInstrumentation | undefined,
  startedAt: number,
  exploredRegions: number,
  found: boolean,
): void {
  if (!instrumentation) {
    return;
  }
  instrumentation.recordDuration("pathfinding.bfs", performance.now() - startedAt);
  instrumentation.incrementCounter("pathfinding.bfs");
  instrumentation.incrementCounter("pathfinding.exploredRegions", exploredRegions);
  instrumentation.incrementCounter(
    found ? "pathfinding.bfsFound" : "pathfinding.bfsUnreachable",
  );
}

function ensureMoveLeg(
  unit: UnitState,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  context?: SharedPathContext,
): MesoRegionId | null {
  if (unit.moveFromId === unit.regionId && unit.moveToId) {
    if (isAllowed(unit.moveToId)) {
      return unit.moveToId;
    }
    unit.moveFromId = null;
    unit.moveToId = null;
  }

  const targetId = unit.moveTargetId;
  if (!targetId) {
    return null;
  }
  const nextStep = context
    ? findSharedNextStep(
        unit.regionId,
        targetId,
        neighborsById,
        isAllowed,
        context,
      )
    : findNextStep(unit.regionId, targetId, neighborsById, isAllowed);
  if (!nextStep) {
    return null;
  }

  unit.moveFromId = unit.regionId;
  unit.moveToId = nextStep;
  return nextStep;
}

function resolveFirstStep(
  startId: MesoRegionId,
  targetId: MesoRegionId,
  previous: Map<MesoRegionId, MesoRegionId | null>,
): MesoRegionId | null {
  let current: MesoRegionId = targetId;
  let prev = previous.get(current) ?? null;
  while (prev && prev !== startId) {
    current = prev;
    prev = previous.get(current) ?? null;
  }
  return prev === startId ? current : null;
}

function resetMovement(unit: UnitState): void {
  unit.moveTargetId = null;
  unit.moveFromId = null;
  unit.moveToId = null;
  unit.moveProgressMs = 0;
}

function isPassable(meso: MesoRegion): boolean {
  return meso.type !== "sea";
}

interface OwnedMesoIndex {
  size: number;
  idsByNationId: Map<NationId, MesoRegionId[]>;
}

const ownedMesoIndexByOwnerMap = new WeakMap<Map<MesoRegionId, NationId>, OwnedMesoIndex>();

/** Lists a nation's regions in owner-map order, indexed once per owner map. */
function getOwnedMesoIds(
  ownerByMesoId: Map<MesoRegionId, NationId>,
  nationId: NationId,
): readonly MesoRegionId[] {
  let index = ownedMesoIndexByOwnerMap.get(ownerByMesoId);
  if (!index || index.size !== ownerByMesoId.size) {
    const idsByNationId = new Map<NationId, MesoRegionId[]>();
    for (const [mesoId, owner] of ownerByMesoId) {
      const list = idsByNationId.get(owner);
      if (list) list.push(mesoId);
      else idsByNationId.set(owner, [mesoId]);
    }
    index = { size: ownerByMesoId.size, idsByNationId };
    ownedMesoIndexByOwnerMap.set(ownerByMesoId, index);
  }
  return index.idsByNationId.get(nationId) ?? [];
}

function collectDefenseTargets(
  nationId: NationId,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  scope?: ReadonlySet<MesoRegionId>,
) {
  const ownedTargets: MesoRegionId[] = [];
  const capitalTargets: MesoRegionId[] = [];
  const cityTargets: MesoRegionId[] = [];
  for (const mesoId of scope ?? getOwnedMesoIds(ownerByMesoId, nationId)) {
    if (ownerByMesoId.get(mesoId) !== nationId) continue;
    const meso = mesoById.get(mesoId);
    if (!meso || !isPassable(meso)) continue;

    ownedTargets.push(mesoId);
    if (meso.building === "capital") capitalTargets.push(mesoId);
    if (meso.building === "city") cityTargets.push(mesoId);
  }
  return { ownedTargets, capitalTargets, cityTargets };
}

function collectIntrusionTargetsByNation(
  units: UnitState[],
  ownerByMesoId: Map<MesoRegionId, NationId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
  warAdjacency: WarAdjacency,
): Map<NationId, MesoRegionId[]> {
  const targets = new Map<NationId, Set<MesoRegionId>>();
  for (const unit of units) {
    const owner = ownerByMesoId.get(unit.regionId);
    if (!owner || owner === unit.nationId) {
      continue;
    }
    if (!isAtWar(unit.nationId, owner, warAdjacency)) {
      continue;
    }
    const meso = mesoById.get(unit.regionId);
    if (!meso || !isPassable(meso)) {
      continue;
    }
    const set = targets.get(owner);
    if (set) {
      set.add(unit.regionId);
    } else {
      targets.set(owner, new Set([unit.regionId]));
    }
  }
  const result = new Map<NationId, MesoRegionId[]>();
  for (const [nationId, set] of targets.entries()) {
    result.set(nationId, [...set]);
  }
  return result;
}

interface OccupationTargetCache {
  mesoRegions: MesoRegion[];
  ownerByMesoId: Map<MesoRegionId, NationId>;
  ownerCount: number;
  occupationByMesoId: Map<MesoRegionId, NationId>;
  occupationCount: number;
  warAdjacency: WarAdjacency;
  result: Map<NationId, MesoRegionId[]>;
}

let occupationTargetCache: OccupationTargetCache | null = null;

/** Returns the memoized result while owners, occupation and wars are unchanged. */
function collectOccupationTargetsByNation(
  mesoRegions: MesoRegion[],
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
): Map<NationId, MesoRegionId[]> {
  const cached = occupationTargetCache;
  if (
    cached &&
    cached.mesoRegions === mesoRegions &&
    cached.ownerByMesoId === ownerByMesoId &&
    cached.ownerCount === ownerByMesoId.size &&
    cached.occupationByMesoId === occupationByMesoId &&
    cached.occupationCount === occupationByMesoId.size &&
    cached.warAdjacency === warAdjacency
  ) {
    return cached.result;
  }
  const result = buildOccupationTargetsByNation(
    mesoRegions,
    ownerByMesoId,
    occupationByMesoId,
    warAdjacency,
  );
  occupationTargetCache = {
    mesoRegions,
    ownerByMesoId,
    ownerCount: ownerByMesoId.size,
    occupationByMesoId,
    occupationCount: occupationByMesoId.size,
    warAdjacency,
    result,
  };
  return result;
}

function buildOccupationTargetsByNation(
  mesoRegions: MesoRegion[],
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
): Map<NationId, MesoRegionId[]> {
  const targets = new Map<NationId, Set<MesoRegionId>>();
  for (const meso of mesoRegions) {
    if (!isPassable(meso)) {
      continue;
    }
    const owner = ownerByMesoId.get(meso.id);
    if (!owner) {
      continue;
    }
    if (occupationByMesoId.has(meso.id)) {
      continue;
    }
    const enemies = warAdjacency.get(owner);
    if (!enemies || enemies.size === 0) {
      continue;
    }
    for (const enemyId of enemies) {
      const set = targets.get(enemyId);
      if (set) {
        set.add(meso.id);
      } else {
        targets.set(enemyId, new Set([meso.id]));
      }
    }
  }
  const result = new Map<NationId, MesoRegionId[]>();
  for (const [nationId, set] of targets.entries()) {
    result.set(nationId, [...set]);
  }
  return result;
}

function assignDefenseTargets(
  units: UnitState[],
  nationId: NationId,
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  borderTargets: MesoRegionId[],
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
  regionScope?: ReadonlySet<MesoRegionId>,
): void {
  if (units.length === 0) {
    return;
  }
  if (regionScope) {
    assignScopedDefenseTargets(
      units,
      nationId,
      intrusionTargets,
      liberationTargets,
      borderTargets,
      regionScope,
      mesoById,
      ownerByMesoId,
    );
    return;
  }

  const intrusionList = selectTargetsForUnits(
    intrusionTargets,
    Math.min(units.length, intrusionTargets.length),
    mesoById,
    "even",
  );
  const intrusionSet = new Set(intrusionList);
  const liberationList = selectTargetsForUnits(
    liberationTargets,
    Math.min(units.length, liberationTargets.length),
    mesoById,
    "even",
  );
  const liberationSet = new Set(liberationList);
  const borderList = selectTargetsForUnits(
    borderTargets,
    Math.min(units.length, borderTargets.length),
    mesoById,
    "spread",
  );
  const borderSet = new Set(borderList);
  const { ownedTargets, capitalTargets, cityTargets } = collectDefenseTargets(
    nationId, mesoById, ownerByMesoId,
  );

  if (
    intrusionSet.size === 0 &&
    liberationSet.size === 0 &&
    borderSet.size === 0 &&
    ownedTargets.length === 0
  ) {
    clearUnitMovement(units);
    return;
  }

  const orderedUnits = [...units].sort((a, b) => a.id.localeCompare(b.id));
  const assignedTargets = new Set<MesoRegionId>();
  let remainingUnits = orderedUnits;

  if (capitalTargets.length > 0 && remainingUnits.length > 0) {
    const capitalSet = new Set(capitalTargets);
    remainingUnits = keepExistingTargets(
      remainingUnits,
      capitalSet,
      assignedTargets,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, capitalSet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      capitalSet,
      assignedTargets,
      neighborsById,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
      instrumentation,
    );
  }

  if (cityTargets.length > 0 && remainingUnits.length > 0) {
    const cityList = selectTargetsForUnits(
      cityTargets,
      Math.min(remainingUnits.length, cityTargets.length),
      mesoById,
      "even",
    );
    const citySet = new Set(cityList);
    remainingUnits = keepExistingTargets(
      remainingUnits,
      citySet,
      assignedTargets,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, citySet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      citySet,
      assignedTargets,
      neighborsById,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
      instrumentation,
    );
  }

  if (intrusionSet.size > 0 && remainingUnits.length > 0) {
    remainingUnits = keepExistingTargets(
      remainingUnits,
      intrusionSet,
      assignedTargets,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, intrusionSet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      intrusionSet,
      assignedTargets,
      neighborsById,
      (id) => isPassableForNation(id, nationId, mesoById, ownerByMesoId, warAdjacency),
      instrumentation,
    );
  }

  if (liberationSet.size > 0 && remainingUnits.length > 0) {
    remainingUnits = keepExistingTargets(
      remainingUnits,
      liberationSet,
      assignedTargets,
      (id) => isLiberationTarget(id, nationId, ownerByMesoId, occupationByMesoId, mesoById),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, liberationSet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      liberationSet,
      assignedTargets,
      neighborsById,
      (id) => isPassableForNation(id, nationId, mesoById, ownerByMesoId, warAdjacency),
      instrumentation,
    );
  }

  if (borderSet.size > 0 && remainingUnits.length > 0) {
    remainingUnits = keepExistingTargets(
      remainingUnits,
      borderSet,
      assignedTargets,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, borderSet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      borderSet,
      assignedTargets,
      neighborsById,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
      instrumentation,
    );
  }

  if (ownedTargets.length > 0 && remainingUnits.length > 0) {
    const interiorTargets = selectTargetsForUnits(
      ownedTargets,
      Math.min(remainingUnits.length, ownedTargets.length),
      mesoById,
      "even",
    );
    const interiorSet = new Set(interiorTargets);
    remainingUnits = keepExistingTargets(
      remainingUnits,
      interiorSet,
      assignedTargets,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
    );
    remainingUnits = assignUnitsOnTarget(remainingUnits, interiorSet, assignedTargets);
    remainingUnits = assignNearestTargets(
      remainingUnits,
      interiorSet,
      assignedTargets,
      neighborsById,
      (id) => isOwnedPassable(id, nationId, mesoById, ownerByMesoId),
      instrumentation,
    );
  }

  if (remainingUnits.length > 0) {
    const stackTargets = pickDefenseStackTargets(
      intrusionTargets,
      liberationTargets,
      borderTargets,
      ownedTargets,
    );
    if (stackTargets.length > 0) {
      assignStackedTargets(remainingUnits, stackTargets);
      remainingUnits = [];
    }
  }

  clearUnitMovement(remainingUnits);
}

function assignScopedDefenseTargets(
  units: UnitState[],
  nationId: NationId,
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  borderTargets: MesoRegionId[],
  regionScope: ReadonlySet<MesoRegionId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
): void {
  const { ownedTargets, capitalTargets, cityTargets } = collectDefenseTargets(
    nationId, mesoById, ownerByMesoId, regionScope,
  );
  const tiers = [
    capitalTargets,
    cityTargets,
    intrusionTargets,
    liberationTargets,
    borderTargets,
    ownedTargets,
  ].map(uniqueSortedIds);
  const allTargets = new Set(tiers.flat());
  if (allTargets.size === 0) {
    clearUnitMovement(units);
    return;
  }

  const assignedTargets = new Set<MesoRegionId>();
  const remainingAfterExisting: UnitState[] = [];
  for (const unit of [...units].sort((a, b) => a.id.localeCompare(b.id))) {
    const targetId = unit.moveTargetId;
    if (targetId && allTargets.has(targetId) && !assignedTargets.has(targetId)) {
      assignedTargets.add(targetId);
    } else {
      remainingAfterExisting.push(unit);
    }
  }

  let remainingUnits = remainingAfterExisting;
  for (const targets of tiers) {
    if (remainingUnits.length === 0 || targets.length === 0) {
      continue;
    }
    const targetSet = new Set(targets);
    remainingUnits = assignUnitsOnTarget(
      remainingUnits,
      targetSet,
      assignedTargets,
    );
    remainingUnits = assignClosestTargetsByCenter(
      remainingUnits,
      targetSet,
      assignedTargets,
      mesoById,
    );
  }

  if (remainingUnits.length > 0) {
    const stackTargets = pickDefenseStackTargets(
      intrusionTargets,
      liberationTargets,
      borderTargets,
      ownedTargets,
    );
    assignStackedTargets(
      remainingUnits,
      stackTargets.length > 0 ? stackTargets : [...allTargets],
    );
  }
}

function assignClosestTargetsByCenter(
  units: UnitState[],
  targetSet: Set<MesoRegionId>,
  assignedTargets: Set<MesoRegionId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
): UnitState[] {
  const remainingUnits: UnitState[] = [];
  for (const unit of units) {
    const candidates = [...targetSet].filter(
      (targetId) => !assignedTargets.has(targetId),
    );
    if (candidates.length === 0) {
      remainingUnits.push(unit);
      continue;
    }
    const unitCenter = mesoById.get(unit.regionId)?.center;
    const targetId = candidates.reduce((bestId, candidateId) => {
      if (!unitCenter) {
        return compareIds(candidateId, bestId) < 0 ? candidateId : bestId;
      }
      const bestCenter = mesoById.get(bestId)?.center ?? unitCenter;
      const candidateCenter = mesoById.get(candidateId)?.center ?? unitCenter;
      const bestDistance = distanceSq(unitCenter, bestCenter);
      const candidateDistance = distanceSq(unitCenter, candidateCenter);
      return candidateDistance < bestDistance ||
        (candidateDistance === bestDistance && compareIds(candidateId, bestId) < 0)
        ? candidateId
        : bestId;
    });
    if (unit.moveTargetId !== targetId) {
      unit.moveTargetId = targetId;
      unit.moveFromId = null;
      unit.moveToId = null;
      unit.moveProgressMs = 0;
    }
    assignedTargets.add(targetId);
  }
  return remainingUnits;
}

function uniqueSortedIds(ids: MesoRegionId[]): MesoRegionId[] {
  return [...new Set(ids)].sort(compareIds);
}

function assignOccupationTargets(
  units: UnitState[],
  nationId: NationId,
  occupationTargets: MesoRegionId[],
  mesoById: Map<MesoRegionId, MesoRegion>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
  instrumentation?: SimulationInstrumentation,
): void {
  if (units.length === 0) {
    return;
  }
  if (occupationTargets.length === 0) {
    clearUnitMovement(units);
    return;
  }

  const targetSet = new Set(occupationTargets);
  const targetList = [...targetSet];
  if (targetSet.size === 0) {
    clearUnitMovement(units);
    return;
  }

  const orderedUnits = [...units].sort((a, b) => a.id.localeCompare(b.id));
  const assignedTargets = new Set<MesoRegionId>();
  let remainingUnits = orderedUnits;

  remainingUnits = keepExistingTargets(
    remainingUnits,
    targetSet,
    assignedTargets,
    (id) => isEnemyTarget(id, nationId, mesoById, ownerByMesoId, warAdjacency),
  );
  remainingUnits = assignUnitsOnTarget(remainingUnits, targetSet, assignedTargets);
  remainingUnits = assignNearestTargets(
    remainingUnits,
    targetSet,
    assignedTargets,
    neighborsById,
    (id) => isPassableForNation(id, nationId, mesoById, ownerByMesoId, warAdjacency),
    instrumentation,
  );

  if (remainingUnits.length > 0) {
    assignStackedTargets(remainingUnits, targetList);
    remainingUnits = [];
  }

  clearUnitMovement(remainingUnits);
}

function collectLiberationTargetsByNation(
  occupationByMesoId: Map<MesoRegionId, NationId>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
): Map<NationId, MesoRegionId[]> {
  const result = new Map<NationId, MesoRegionId[]>();
  for (const [mesoId, occupier] of occupationByMesoId.entries()) {
    const owner = ownerByMesoId.get(mesoId);
    if (!owner || occupier === owner) {
      continue;
    }
    const meso = mesoById.get(mesoId);
    if (!meso || !isPassable(meso)) {
      continue;
    }
    const list = result.get(owner);
    if (list) {
      list.push(mesoId);
    } else {
      result.set(owner, [mesoId]);
    }
  }
  return result;
}

function pickDefenseStackTargets(
  intrusionTargets: MesoRegionId[],
  liberationTargets: MesoRegionId[],
  borderTargets: MesoRegionId[],
  ownedTargets: MesoRegionId[],
): MesoRegionId[] {
  if (intrusionTargets.length > 0) {
    return intrusionTargets;
  }
  if (liberationTargets.length > 0) {
    return liberationTargets;
  }
  if (borderTargets.length > 0) {
    return borderTargets;
  }
  return ownedTargets;
}

function determineDefenseUnitCount(
  totalUnits: number,
  intrusionCount: number,
  liberationCount: number,
  occupationCount: number,
): number {
  if (totalUnits <= 0) {
    return 0;
  }
  let ratio = 0.4;
  if (intrusionCount > 0) {
    ratio = 0.7;
  } else if (liberationCount > 0) {
    ratio = 0.6;
  } else if (occupationCount > 0) {
    ratio = 0.4;
  } else {
    ratio = 1;
  }
  const minCount = intrusionCount > 0 || liberationCount > 0 || occupationCount > 0 ? 1 : 0;
  return clamp(Math.round(totalUnits * ratio), minCount, totalUnits);
}

function clearUnitMovement(units: UnitState[]): void {
  for (const unit of units) {
    unit.moveTargetId = null;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
  }
}

function keepExistingTargets(
  units: UnitState[],
  targetSet: Set<MesoRegionId>,
  assignedTargets: Set<MesoRegionId>,
  isTargetStillValid: (id: MesoRegionId) => boolean,
): UnitState[] {
  const remaining: UnitState[] = [];
  for (const unit of units) {
    const targetId = unit.moveTargetId;
    if (!targetId) {
      remaining.push(unit);
      continue;
    }
    if (!targetSet.has(targetId)) {
      remaining.push(unit);
      continue;
    }
    if (!isTargetStillValid(targetId)) {
      remaining.push(unit);
      continue;
    }
    if (assignedTargets.has(targetId)) {
      remaining.push(unit);
      continue;
    }
    assignedTargets.add(targetId);
  }
  return remaining;
}

function assignUnitsOnTarget(
  units: UnitState[],
  targetSet: Set<MesoRegionId>,
  assignedTargets: Set<MesoRegionId>,
): UnitState[] {
  const remaining: UnitState[] = [];
  for (const unit of units) {
    if (targetSet.has(unit.regionId) && !assignedTargets.has(unit.regionId)) {
      unit.moveTargetId = unit.regionId;
      unit.moveFromId = null;
      unit.moveToId = null;
      assignedTargets.add(unit.regionId);
    } else {
      remaining.push(unit);
    }
  }
  return remaining;
}

function assignNearestTargets(
  units: UnitState[],
  targetSet: Set<MesoRegionId>,
  assignedTargets: Set<MesoRegionId>,
  neighborsById: Map<MesoRegionId, MesoRegionId[]>,
  isAllowed: (id: MesoRegionId) => boolean,
  instrumentation?: SimulationInstrumentation,
): UnitState[] {
  if (targetSet.size === 0 || assignedTargets.size >= targetSet.size) {
    return units;
  }

  // Assigned targets only grow during this pass, so a failed search stays failed.
  const unreachableRegions = new Set<MesoRegionId>();
  const remaining: UnitState[] = [];
  for (const unit of units) {
    if (assignedTargets.size >= targetSet.size) {
      remaining.push(unit);
      continue;
    }
    const target = findNearestTarget(
      unit.regionId,
      targetSet,
      assignedTargets,
      neighborsById,
      isAllowed,
      instrumentation,
      unreachableRegions,
    );
    if (target) {
      unit.moveTargetId = target;
      assignedTargets.add(target);
    } else {
      remaining.push(unit);
    }
  }
  return remaining;
}

function assignStackedTargets(units: UnitState[], targets: MesoRegionId[]): void {
  const orderedTargets = [...targets].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (orderedTargets.length === 0) {
    return;
  }
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    const nextTarget = orderedTargets[i % orderedTargets.length];
    if (unit.moveTargetId === nextTarget) {
      continue;
    }
    unit.moveTargetId = nextTarget;
    unit.moveFromId = null;
    unit.moveToId = null;
    unit.moveProgressMs = 0;
  }
}

function selectTargetsForUnits(
  targets: MesoRegionId[],
  unitCount: number,
  mesoById: Map<MesoRegionId, MesoRegion>,
  mode: "spread" | "even",
): MesoRegionId[] {
  if (unitCount <= 0) {
    return [];
  }

  const seen = new Set<MesoRegionId>();
  const uniqueTargets: MesoRegionId[] = [];
  for (const target of targets) {
    if (!seen.has(target)) {
      seen.add(target);
      uniqueTargets.push(target);
    }
  }

  if (uniqueTargets.length <= unitCount) {
    return uniqueTargets;
  }

  if (!hasAllCenters(uniqueTargets, mesoById)) {
    return selectEvenlyByIndex(uniqueTargets, unitCount);
  }

  if (mode === "even") {
    return selectEvenlyByAngle(uniqueTargets, unitCount, mesoById);
  }
  return selectSpreadByDistance(uniqueTargets, unitCount, mesoById);
}

function hasAllCenters(
  targets: MesoRegionId[],
  mesoById: Map<MesoRegionId, MesoRegion>,
): boolean {
  for (const target of targets) {
    if (!mesoById.get(target)) {
      return false;
    }
  }
  return true;
}

function selectSpreadByDistance(
  targets: MesoRegionId[],
  unitCount: number,
  mesoById: Map<MesoRegionId, MesoRegion>,
): MesoRegionId[] {
  // Farthest-point sampling with incremental distance updates.
  // Complexity: O(n * unitCount) instead of repeatedly re-scanning selected points.
  const n = targets.length;
  if (n === 0 || unitCount <= 0) {
    return [];
  }
  if (unitCount >= n) {
    return targets;
  }

  // Build center arrays (selectTargetsForUnits ensures centers exist when this is called).
  const xs = new Array<number>(n);
  const ys = new Array<number>(n);
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    const id = targets[i];
    const meso = mesoById.get(id);
    const c = meso?.center;
    // Fallback to 0,0 if somehow missing; this keeps behavior safe.
    const x = c?.x ?? 0;
    const y = c?.y ?? 0;
    xs[i] = x;
    ys[i] = y;
    sumX += x;
    sumY += y;
  }

  const cx = sumX / n;
  const cy = sumY / n;

  // Pick the first point as farthest from centroid (tie-break by id).
  let firstIdx = 0;
  let bestDist = -1;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - cx;
    const dy = ys[i] - cy;
    const dist = dx * dx + dy * dy;
    if (dist > bestDist || (dist === bestDist && targets[i] < targets[firstIdx])) {
      bestDist = dist;
      firstIdx = i;
    }
  }

  const selected: MesoRegionId[] = [targets[firstIdx]];
  const picked = new Array<boolean>(n).fill(false);
  picked[firstIdx] = true;

  // Track each candidate's min distance to any selected point.
  const minDistToSelected = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    if (picked[i]) {
      minDistToSelected[i] = 0;
      continue;
    }
    const dx = xs[i] - xs[firstIdx];
    const dy = ys[i] - ys[firstIdx];
    minDistToSelected[i] = dx * dx + dy * dy;
  }

  while (selected.length < unitCount) {
    // Choose the point maximizing minDistToSelected (tie-break by id).
    let bestIdx = -1;
    let bestMinDist = -1;
    for (let i = 0; i < n; i += 1) {
      if (picked[i]) {
        continue;
      }
      const d = minDistToSelected[i];
      if (d > bestMinDist) {
        bestMinDist = d;
        bestIdx = i;
      } else if (d === bestMinDist && bestIdx !== -1 && targets[i] < targets[bestIdx]) {
        bestIdx = i;
      }
    }

    if (bestIdx === -1) {
      break;
    }

    picked[bestIdx] = true;
    selected.push(targets[bestIdx]);

    // Incrementally update min distances with the newly selected point.
    const bx = xs[bestIdx];
    const by = ys[bestIdx];
    for (let i = 0; i < n; i += 1) {
      if (picked[i]) {
        continue;
      }
      const dx = xs[i] - bx;
      const dy = ys[i] - by;
      const d = dx * dx + dy * dy;
      if (d < minDistToSelected[i]) {
        minDistToSelected[i] = d;
      }
    }
  }

  return selected;
}

function selectEvenlyByIndex(
  targets: MesoRegionId[],
  unitCount: number,
): MesoRegionId[] {
  const step = targets.length / unitCount;
  const used = new Set<number>();
  const selected: MesoRegionId[] = [];

  for (let i = 0; i < unitCount; i += 1) {
    const raw = Math.floor((i + 0.5) * step);
    let index = clamp(raw, 0, targets.length - 1);
    while (used.has(index)) {
      index = (index + 1) % targets.length;
    }
    used.add(index);
    selected.push(targets[index]);
  }

  return selected;
}

function selectEvenlyByAngle(
  targets: MesoRegionId[],
  unitCount: number,
  mesoById: Map<MesoRegionId, MesoRegion>,
): MesoRegionId[] {
  const centers = new Map<MesoRegionId, { x: number; y: number }>();
  for (const target of targets) {
    const meso = mesoById.get(target);
    if (meso) {
      centers.set(target, meso.center);
    }
  }

  let sumX = 0;
  let sumY = 0;
  for (const center of centers.values()) {
    sumX += center.x;
    sumY += center.y;
  }
  const count = centers.size || 1;
  const centroid = { x: sumX / count, y: sumY / count };

  const ordered = targets
    .map((target) => {
      const center = centers.get(target) ?? centroid;
      const angle = Math.atan2(center.y - centroid.y, center.x - centroid.x);
      const radius = distanceSq(center, centroid);
      return { target, angle, radius };
    })
    .sort((a, b) => {
      if (a.angle !== b.angle) {
        return a.angle - b.angle;
      }
      if (a.radius !== b.radius) {
        return a.radius - b.radius;
      }
      return a.target < b.target ? -1 : a.target > b.target ? 1 : 0;
    })
    .map((entry) => entry.target);

  return selectEvenlyByIndex(ordered, unitCount);
}

function distanceSq(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isOwnedPassable(
  id: MesoRegionId,
  nationId: NationId,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
): boolean {
  if (ownerByMesoId.get(id) !== nationId) {
    return false;
  }
  const meso = mesoById.get(id);
  return !!meso && isPassable(meso);
}

function isControlledPassable(
  id: MesoRegionId,
  nationId: NationId,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
): boolean {
  const controller = occupationByMesoId.get(id) ?? ownerByMesoId.get(id);
  if (controller !== nationId) {
    return false;
  }
  const meso = mesoById.get(id);
  return !!meso && isPassable(meso);
}

function isPassableForNation(
  id: MesoRegionId,
  nationId: NationId,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
): boolean {
  const owner = ownerByMesoId.get(id);
  if (!owner) {
    return false;
  }
  const meso = mesoById.get(id);
  if (!meso || !isPassable(meso)) {
    return false;
  }
  if (owner === nationId) {
    return true;
  }
  return isAtWar(nationId, owner, warAdjacency);
}

function isEnemyTarget(
  id: MesoRegionId,
  nationId: NationId,
  mesoById: Map<MesoRegionId, MesoRegion>,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  warAdjacency: WarAdjacency,
): boolean {
  const owner = ownerByMesoId.get(id);
  if (!owner || owner === nationId) {
    return false;
  }
  const meso = mesoById.get(id);
  if (!meso || !isPassable(meso)) {
    return false;
  }
  return isAtWar(nationId, owner, warAdjacency);
}

function isLiberationTarget(
  id: MesoRegionId,
  nationId: NationId,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
): boolean {
  const owner = ownerByMesoId.get(id);
  if (!owner || owner !== nationId) {
    return false;
  }
  const occupier = occupationByMesoId.get(id);
  if (!occupier || occupier === nationId) {
    return false;
  }
  const meso = mesoById.get(id);
  return !!meso && isPassable(meso);
}

function shouldUseWarPath(
  unit: UnitState,
  nationId: NationId,
  ownerByMesoId: Map<MesoRegionId, NationId>,
  occupationByMesoId: Map<MesoRegionId, NationId>,
  mesoById: Map<MesoRegionId, MesoRegion>,
  warAdjacency: WarAdjacency,
): boolean {
  const targetId = unit.moveTargetId;
  if (targetId) {
    if (isEnemyTarget(targetId, nationId, mesoById, ownerByMesoId, warAdjacency)) {
      return true;
    }
    if (
      isLiberationTarget(targetId, nationId, ownerByMesoId, occupationByMesoId, mesoById)
    ) {
      return true;
    }
  }

  const owner = ownerByMesoId.get(unit.regionId);
  if (owner && owner !== nationId) {
    return isAtWar(nationId, owner, warAdjacency);
  }

  const occupier = occupationByMesoId.get(unit.regionId);
  if (occupier && occupier !== nationId) {
    return true;
  }

  return false;
}
