// Runs the possessed nation's offensives as concentrated thrusts: mass on one weak point, then strike together.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { isAmphibiousOwnedUnit } from "./amphibious";
import { issuePlayerLandOrder } from "./player-land-orders";
import type { PlayerFront, PlayerNation } from "./player-nation";
import { getSideTechTier, getTechGapEdge } from "./tech-gap";
import type { UnitState } from "./unit";
import { getUnitCombatStrength } from "./unit-strength";
import { getMesoById, getNeighborsById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** A concentrated attack on one enemy district from one of the player's districts beside it. */
export interface FrontThrust {
  /** Enemy district the thrust takes. */
  targetId: MesoRegionId;
  /** Player-held district beside the target where the troops gather. */
  stagingId: MesoRegionId;
  /** Gathering at the staging district, or attacking the target. */
  phase: "assemble" | "attack";
  /** Fast tick the current phase began. */
  phaseStartedAtTick: number;
}

/** Share of the thrust's troops that must have gathered before it strikes. */
export const THRUST_ASSEMBLED_SHARE = 0.7;
/** Days a thrust waits for stragglers before striking with what has gathered. */
export const THRUST_ASSEMBLY_DAYS = 30;
/** Value of the buildings a thrust may take. */
const TARGET_VALUE: Record<string, number> = { capital: 40, city: 20, port: 15 };

/** Strength odds of a thrust. */
export interface ThrustOdds {
  attack: number;
  defense: number;
  /** Attack over defense, counting the research gap. */
  ratio: number;
}

/**
 * Advances one offensive front by a slow tick: picks a weak point, gathers the committed troops beside it,
 * then sends them all in together; once it falls, the next thrust starts from there.
 *
 * @param world World to update.
 * @param player The possessed nation.
 * @param enemyId Enemy of the front.
 * @param front The front's settings; its thrust is updated in place.
 */
export function updateFrontThrust(world: WorldState, player: PlayerNation, enemyId: NationId, front: PlayerFront): void {
  const owners = getOwnerByMesoId(world);
  let thrust = front.thrust;
  if (thrust && (owners.get(thrust.targetId) !== enemyId || world.occupation.mesoById.get(thrust.targetId) === player.nationId)) {
    // The target fell: its troops become free for the next thrust.
    for (const [unitId, destination] of player.landOrders) if (destination === thrust.targetId) player.landOrders.delete(unitId);
    player.commandRevision += 1;
    thrust = front.thrust = undefined;
  }
  if (!thrust) {
    const choice = chooseThrustTarget(world, player.nationId, enemyId);
    if (!choice) return;
    thrust = front.thrust = { ...choice, phase: "assemble", phaseStartedAtTick: world.time.fastTick };
  }
  const land = getPlayerLandUnits(world, player);
  const committed = land.filter((unit) => isThrustOrder(player.landOrders.get(unit.id), thrust!));
  const budget = Math.ceil(land.length * front.commitment) - committed.length;
  if (thrust.phase === "assemble" && budget > 0) issuePlayerLandOrder(world, thrust.stagingId, budget);
  if (thrust.phase !== "assemble") return;
  const gathered = land.filter((unit) => player.landOrders.get(unit.id) === thrust!.stagingId && unit.regionId === thrust!.stagingId);
  const assigned = land.filter((unit) => player.landOrders.get(unit.id) === thrust!.stagingId);
  const waited = world.time.fastTick - thrust.phaseStartedAtTick >= THRUST_ASSEMBLY_DAYS;
  if (!assigned.length || (gathered.length < assigned.length * THRUST_ASSEMBLED_SHARE && !waited)) return;
  for (const unit of assigned) player.landOrders.set(unit.id, thrust.targetId);
  thrust.phase = "attack";
  thrust.phaseStartedAtTick = world.time.fastTick;
  player.commandRevision += 1;
}

/**
 * Releases every marching order of a front's thrust.
 *
 * @param player The possessed nation.
 * @param front The front whose thrust ends.
 */
export function clearFrontThrust(player: PlayerNation, front: PlayerFront): void {
  const thrust = front.thrust;
  if (!thrust) return;
  for (const [unitId, destination] of player.landOrders) if (isThrustOrder(destination, thrust)) player.landOrders.delete(unitId);
  front.thrust = undefined;
  player.commandRevision += 1;
}

/**
 * Picks the enemy district on the player's side of the front that is best to take next: valuable, half
 * surrounded already, and lightly held.
 *
 * @param world World to read.
 * @param nationId The attacking nation.
 * @param enemyId The enemy.
 * @returns The target and the district beside it to gather in, or undefined when no enemy district borders the player.
 */
export function chooseThrustTarget(world: WorldState, nationId: NationId, enemyId: NationId): { targetId: MesoRegionId; stagingId: MesoRegionId } | undefined {
  const owners = getOwnerByMesoId(world);
  const regions = getMesoById(world);
  const neighbors = getNeighborsById(world);
  const occupation = world.occupation.mesoById;
  const held = (id: MesoRegionId) => regions.get(id)?.type !== "sea" &&
    ((owners.get(id) === nationId && !occupation.has(id)) || occupation.get(id) === nationId);
  const strengthAt = indexLandStrength(world);
  const ownStrength = Math.max(1, [...world.units].reduce((sum, unit) => sum + (unit.nationId === nationId && unit.domain === "land" ? getUnitCombatStrength(unit) : 0), 0));
  let best: { targetId: MesoRegionId; stagingId: MesoRegionId; score: number } | undefined;
  for (const region of world.mesoRegions) {
    if (region.type === "sea" || owners.get(region.id) !== enemyId || occupation.get(region.id) === nationId) continue;
    const around = neighbors.get(region.id) ?? [];
    const staging = around.filter(held);
    if (!staging.length) continue;
    const defense = (strengthAt.get(region.id)?.get(enemyId) ?? 0) +
      0.5 * around.reduce((sum, id) => sum + (strengthAt.get(id)?.get(enemyId) ?? 0), 0);
    const score = (TARGET_VALUE[region.building ?? ""] ?? 5) + 6 * staging.length - 60 * defense / ownStrength;
    if (best && (score < best.score || (score === best.score && region.id >= best.targetId))) continue;
    const stagingId = [...staging].sort((a, b) => (strengthAt.get(b)?.get(nationId) ?? 0) - (strengthAt.get(a)?.get(nationId) ?? 0) || (a < b ? -1 : 1))[0]!;
    best = { targetId: region.id, stagingId, score };
  }
  return best && { targetId: best.targetId, stagingId: best.stagingId };
}

/**
 * Rates a front's current thrust: the committed troops against the enemy at and around the target.
 *
 * @param world World to read.
 * @param player The possessed nation.
 * @param front The front to rate.
 * @param enemyId Enemy of the front.
 * @returns The odds, or undefined without a thrust.
 */
export function getThrustOdds(world: WorldState, player: PlayerNation, front: PlayerFront, enemyId: NationId): ThrustOdds | undefined {
  const thrust = front.thrust;
  if (!thrust) return undefined;
  const ours = getPlayerLandUnits(world, player).filter((unit) => isThrustOrder(player.landOrders.get(unit.id), thrust));
  const around = new Set([thrust.targetId, ...(getNeighborsById(world).get(thrust.targetId) ?? [])]);
  const theirs = world.units.filter((unit) => unit.nationId === enemyId && unit.domain === "land" && unit.manpower > 0 && around.has(unit.regionId));
  const attack = ours.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
  const defense = theirs.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
  const ourTier = getSideTechTier(ours), theirTier = getSideTechTier(theirs);
  const ratio = attack * Math.sqrt(getTechGapEdge(ourTier, theirTier)) / Math.max(1, defense * Math.sqrt(getTechGapEdge(theirTier, ourTier)));
  return { attack, defense, ratio };
}

/** True when a marching order belongs to the thrust. */
function isThrustOrder(destination: MesoRegionId | undefined, thrust: FrontThrust): boolean {
  return destination === thrust.stagingId || destination === thrust.targetId;
}

/** The possessed nation's land units that the player may order. */
function getPlayerLandUnits(world: WorldState, player: PlayerNation): UnitState[] {
  return world.units.filter((unit) => unit.domain === "land" && unit.nationId === player.nationId && unit.manpower > 0 && !isAmphibiousOwnedUnit(world, unit.id));
}

/** Land strength per district and nation. */
function indexLandStrength(world: WorldState): Map<MesoRegionId, Map<NationId, number>> {
  const result = new Map<MesoRegionId, Map<NationId, number>>();
  for (const unit of world.units) {
    if (unit.domain !== "land" || unit.manpower <= 0) continue;
    const byNation = result.get(unit.regionId) ?? new Map<NationId, number>();
    byNation.set(unit.nationId, (byNation.get(unit.nationId) ?? 0) + getUnitCombatStrength(unit));
    result.set(unit.regionId, byNation);
  }
  return result;
}
