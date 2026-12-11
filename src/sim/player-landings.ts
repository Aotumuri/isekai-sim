// Explains the possessed nation's landings: why one cannot be planned, and how each planned one is coming along.
import type { MesoRegionId } from "../worldgen/meso-region";
import { getCachedMaritimeRoute, isEffectivelyControlledPort } from "./maritime-supply";
import { getPlayerNation } from "./player-nation";
import { DAYS_PER_FAST_TICK } from "./time";
import { buildWarAdjacency, isAtWar } from "./war-state";
import { getMesoById, getNeighborsById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Why a landing at a district cannot be planned. */
export type PlayerLandingIssue = "not-enemy" | "not-coast" | "no-departure-port" | "no-sea-route" | "already-planned" | "too-many-units";

/** Where a planned landing stands. */
export type PlayerLandingStage = "waiting-transport" | "waiting-escort" | "waiting-troops" | "gathering" | "ready" | "sailing" | "landed" | "beaten-back" | "called-off";

/** One planned landing as the possession deck shows it. */
export interface PlayerLandingStatus {
  id: string;
  destinationId: MesoRegionId;
  stage: PlayerLandingStage;
  transports: { have: number; need: number };
  escorts: { have: number; need: number };
  troops: { have: number; need: number };
  /** Days until the fleet has gathered, while gathering. */
  etaDays: number | null;
  /** Why the plan ended, when it was called off. */
  reason: string | null;
}

/**
 * Finds why the possessed nation cannot plan a landing at a district.
 *
 * @param world World to read.
 * @param destination District to land at.
 * @param unitCount Land units to embark.
 * @returns The first issue, or null when a plan can be made.
 */
export function getPlayerLandingIssue(world: WorldState, destination: MesoRegionId, unitCount: number): PlayerLandingIssue | null {
  const player = getPlayerNation(world);
  if (!player) return "not-enemy";
  const enemyId = world.occupation.mesoById.get(destination) ?? getOwnerByMesoId(world).get(destination);
  if (!enemyId || enemyId === player.nationId || !isAtWar(player.nationId, enemyId, buildWarAdjacency(world.wars))) return "not-enemy";
  const regions = getMesoById(world);
  const region = regions.get(destination);
  const coastal = (getNeighborsById(world).get(destination) ?? []).some((id) => regions.get(id)?.type === "sea");
  if (!region || region.type === "sea" || (!coastal && region.building !== "port")) return "not-coast";
  const ports = world.mesoRegions.filter((item) => isEffectivelyControlledPort(world, player.nationId, item.id));
  if (!ports.length) return "no-departure-port";
  if (!ports.some((port) => getCachedMaritimeRoute(world, world.supplyAssessment.maritimeConnectivity, port.id, destination))) return "no-sea-route";
  if (world.amphibiousOperations.capabilityDemands.some((demand) => demand.nationId === player.nationId && demand.destinationPortId === destination &&
    demand.state !== "expired" && demand.state !== "cancelled")) return "already-planned";
  if (unitCount > world.units.filter((unit) => unit.nationId === player.nationId && unit.domain === "land").length) return "too-many-units";
  return null;
}

/**
 * Lists the possessed nation's landing plans, newest first.
 *
 * @param world World to read.
 * @returns The status of every plan the player made.
 */
export function listPlayerLandings(world: WorldState): PlayerLandingStatus[] {
  const player = getPlayerNation(world);
  if (!player) return [];
  const state = world.amphibiousOperations;
  const result: PlayerLandingStatus[] = [];
  for (const id of player.landingPlanIds) {
    const demand = state.capabilityDemands.find((item) => item.id === id);
    if (!demand) continue;
    const operation = state.operations.find((item) => item.capabilityDemandId === id);
    result.push({
      id, destinationId: demand.destinationPortId,
      stage: getStage(demand.state, operation),
      transports: { have: demand.availableTransportCount, need: demand.desiredTransportCount },
      escorts: { have: demand.availableEscortCount, need: demand.desiredEscortCount },
      troops: { have: demand.availableLandingUnitCount, need: demand.playerPlan?.unitCount ?? demand.desiredLandingUnitCount },
      etaDays: demand.state === "assembling" ? Math.ceil(demand.assemblyEtaTicks * DAYS_PER_FAST_TICK) : null,
      reason: operation?.cancellationReason ?? (demand.state === "expired" || demand.state === "cancelled" ? demand.waitingReason : null),
    });
  }
  return result.reverse();
}

/** Maps the planner's states onto the stages the player sees. */
function getStage(state: string, operation: { phase: string; beachheadOutcome: string } | undefined): PlayerLandingStage {
  if (operation) {
    if (operation.phase === "cancelled") return "called-off";
    if (operation.phase === "landed") return operation.beachheadOutcome === "failure" ? "beaten-back" : "landed";
    return "sailing";
  }
  switch (state) {
    case "waiting-transport": return "waiting-transport";
    case "waiting-escort": return "waiting-escort";
    case "waiting-landing-force": return "waiting-troops";
    case "assembling": return "gathering";
    case "ready": return "ready";
    default: return "called-off";
  }
}
