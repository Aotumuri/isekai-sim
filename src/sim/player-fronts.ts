// Turns the possessed nation's per-enemy front settings into marching orders and ceasefire diplomacy.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { offerPeace } from "./diplomatic-peace";
import { isAmphibiousOwnedUnit, queuePlayerLanding } from "./amphibious";
import { getMilitaryRoutingOwners } from "./military-access";
import { getPlayerNation, type FrontStance, type PlayerFront, type PlayerNation } from "./player-nation";
import { issuePlayerLandOrder } from "./player-land-orders";
import { acceptPeaceOffer, getWarNegotiation } from "./war-negotiations";
import { buildWarAdjacency, findWar, isAtWar } from "./war-state";
import { getMesoById, getNeighborsById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Commitment shares the UI offers for an offensive front. */
export const FRONT_COMMITMENTS: readonly number[] = [0.25, 0.5, 1];

/** Slow ticks between ceasefire offers on a defensive front. */
const CEASEFIRE_INTERVAL_SLOW_TICKS = 10;

const DEFAULT_COMMITMENT = 0.5;

/**
 * Returns the standing orders for the war against an enemy, defaulting to a defensive front.
 *
 * @param player The possessed nation.
 * @param enemyId The enemy nation.
 * @returns The front settings; the default is not stored.
 */
export function getPlayerFront(player: PlayerNation, enemyId: NationId): PlayerFront {
  return player.fronts?.get(enemyId) ?? { stance: "defend", commitment: DEFAULT_COMMITMENT };
}

/**
 * Sets the stance of one front; leaving offensive recalls the marching orders so the troops return to the AI.
 *
 * @param world World that holds the player nation.
 * @param enemyId The enemy nation of the front.
 * @param stance New stance.
 * @param commitment Optional share (0..1) of the army allowed on this front.
 */
export function setPlayerFront(world: WorldState, enemyId: NationId, stance: FrontStance, commitment?: number): void {
  const player = getPlayerNation(world);
  if (!player) return;
  const fronts = (player.fronts ??= new Map());
  const old = getPlayerFront(player, enemyId);
  fronts.set(enemyId, { stance, commitment: Math.min(1, Math.max(0.05, commitment ?? old.commitment)) });
  if (stance === "defend" && old.stance === "offensive") recallFrontOrders(world, player, enemyId);
}

/**
 * Pulls a front forward to a drawn objective: the front turns offensive and marches on that district until it is taken.
 *
 * @param world World that holds the player nation.
 * @param districtId An enemy district at war with the player.
 * @param commitment Share (0..1) of the army allowed on this front.
 * @returns True when the district belongs to an enemy the player is at war with.
 */
export function advanceFrontTo(world: WorldState, districtId: MesoRegionId, commitment?: number): boolean {
  const player = getPlayerNation(world);
  const owner = getOwnerByMesoId(world).get(districtId);
  if (!player || !owner || !findWar(world.wars, player.nationId, owner)) return false;
  setPlayerFront(world, owner, "offensive", commitment);
  player.fronts!.get(owner)!.objectiveId = districtId;
  return true;
}

/**
 * Launches a naval landing at an enemy port from the nearest of the player's ports that can sail.
 *
 * @param world World that holds the player nation.
 * @param destination The enemy port district.
 * @param unitCount Land units to embark.
 * @returns True when a landing plan was queued.
 */
export function launchLandingAt(world: WorldState, destination: MesoRegionId, unitCount: number): boolean {
  const player = getPlayerNation(world);
  if (!player) return false;
  const owners = getOwnerByMesoId(world);
  const centers = getMesoById(world);
  const target = centers.get(destination)?.center;
  const ports = world.mesoRegions.filter((region) => region.building === "port" && owners.get(region.id) === player.nationId)
    .sort((a, b) => !target ? 0 : Math.hypot(a.center.x - target.x, a.center.y - target.y) - Math.hypot(b.center.x - target.x, b.center.y - target.y));
  for (const port of ports.slice(0, 8)) if (queuePlayerLanding(world, port.id, destination, unitCount, world.time.fastTick)) return true;
  return false;
}

/** Removes the marching orders whose destination lies in the enemy's land. */
function recallFrontOrders(world: WorldState, player: PlayerNation, enemyId: NationId): void {
  const owners = getOwnerByMesoId(world);
  let removed = false;
  for (const [unitId, regionId] of player.landOrders) {
    if (owners.get(regionId) !== enemyId) continue;
    player.landOrders.delete(unitId);
    removed = true;
  }
  if (removed) player.commandRevision += 1;
}

/**
 * Lists the enemies the possessed nation is currently at war with.
 *
 * @param world World to read.
 * @param player The possessed nation.
 * @returns Enemy nation ids in war order.
 */
export function getFrontEnemies(world: WorldState, player: PlayerNation): NationId[] {
  return world.wars.filter((war) => war.nationAId === player.nationId || war.nationBId === player.nationId)
    .map((war) => (war.nationAId === player.nationId ? war.nationBId : war.nationAId));
}

/**
 * Finds the enemy district nearest to the idle troops that the player has not occupied yet.
 *
 * @param world World to read.
 * @param player The possessed nation.
 * @param enemyId The enemy whose land is searched.
 * @param sources Districts where idle troops stand.
 * @returns The district to attack, or undefined when no enemy district is reachable.
 */
export function findFrontTarget(world: WorldState, player: PlayerNation, enemyId: NationId, sources: Iterable<MesoRegionId>): MesoRegionId | undefined {
  const regions = getMesoById(world);
  const owners = getMilitaryRoutingOwners(world, player.nationId);
  const neighbors = getNeighborsById(world);
  const wars = buildWarAdjacency(world.wars);
  const passable = (id: MesoRegionId) => {
    const owner = owners.get(id);
    const region = regions.get(id);
    return !!region && region.type !== "sea" && (owner === player.nationId || (!!owner && isAtWar(player.nationId, owner, wars)));
  };
  const seen = new Set<MesoRegionId>();
  const queue: MesoRegionId[] = [];
  for (const id of [...sources].sort()) if (!seen.has(id)) { seen.add(id); queue.push(id); }
  for (const id of queue) {
    if (owners.get(id) === enemyId && world.occupation.mesoById.get(id) !== player.nationId) return id;
    for (const next of neighbors.get(id) ?? []) {
      if (seen.has(next) || !passable(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return undefined;
}

/** Keeps every offensive front supplied with marching orders against the nearest unoccupied enemy district. */
function updateOffensiveFronts(world: WorldState, player: PlayerNation): void {
  if (player.commandMode !== "assisted") return;
  const owners = getOwnerByMesoId(world);
  const land = world.units.filter((unit) => unit.domain === "land" && unit.nationId === player.nationId && unit.manpower > 0 && !isAmphibiousOwnedUnit(world, unit.id));
  for (const enemyId of getFrontEnemies(world, player)) {
    const front = getPlayerFront(player, enemyId);
    if (front.stance !== "offensive") continue;
    const objective = front.objectiveId;
    if (objective && (owners.get(objective) !== enemyId || world.occupation.mesoById.get(objective) === player.nationId)) {
      // The drawn line has been reached: hand the front back to the AI commanders.
      setPlayerFront(world, enemyId, "defend");
      continue;
    }
    let committed = 0;
    for (const regionId of player.landOrders.values()) if (owners.get(regionId) === enemyId) committed++;
    const budget = Math.ceil(land.length * front.commitment) - committed;
    if (budget <= 0) continue;
    const idle = land.filter((unit) => !player.landOrders.has(unit.id));
    if (!idle.length) continue;
    const target = objective ?? findFrontTarget(world, player, enemyId, idle.map((unit) => unit.regionId));
    if (target) issuePlayerLandOrder(world, target, budget);
  }
}

/** Offers white peace on defensive fronts and accepts the enemy's offers when they cost the player nothing. */
function updateCeasefires(world: WorldState, player: PlayerNation): void {
  const interval = world.time.slowTick % CEASEFIRE_INTERVAL_SLOW_TICKS === 0;
  for (const enemyId of getFrontEnemies(world, player)) {
    if (getPlayerFront(player, enemyId).stance !== "defend") continue;
    const war = findWar(world.wars, player.nationId, enemyId);
    if (!war) continue;
    const incoming = getWarNegotiation(world, war).offers.get(enemyId);
    if (incoming && incoming.source !== "opening" && isHarmlessForPlayer(incoming.terms) && acceptPeaceOffer(world, player.nationId, enemyId, incoming.revision)) continue;
    if (!interval) continue;
    const own = getWarNegotiation(world, war).offers.get(player.nationId);
    const alreadyOffered = own?.source === "manual" && isHarmlessForPlayer(own.terms) && !own.terms.offeredRegionIds.length && !own.terms.demandedRegionIds.length;
    if (!alreadyOffered) offerPeace(world, player.nationId, enemyId);
  }
}

/** True when the proposer demands nothing from the recipient. */
function isHarmlessForPlayer(terms: { demandedRegionIds: readonly unknown[]; demandedWeapons: number; offeredWeapons: number; resourceReparation?: unknown; puppetTarget?: boolean; partition?: unknown; localSubject?: boolean }): boolean {
  return !terms.demandedRegionIds.length && terms.demandedWeapons <= terms.offeredWeapons && !terms.resourceReparation && !terms.puppetTarget && !terms.partition && !terms.localSubject;
}

/**
 * Sends a white-peace offer to every enemy at once.
 *
 * @param world World that holds the player nation.
 * @returns How many offers were made.
 */
export function offerCeasefireEverywhere(world: WorldState): number {
  const player = getPlayerNation(world);
  if (!player) return 0;
  let sent = 0;
  for (const enemyId of getFrontEnemies(world, player)) if (offerPeace(world, player.nationId, enemyId)) sent++;
  return sent;
}

/**
 * Applies the player's standing front orders; runs once per slow tick.
 *
 * @param world World to update.
 */
export function updatePlayerFronts(world: WorldState): void {
  const player = getPlayerNation(world);
  if (!player || !world.wars.length) return;
  if (player.autoCeasefire) updateCeasefires(world, player);
  updateOffensiveFronts(world, player);
}
