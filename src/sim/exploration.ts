// Sends expeditions from coastal nations toward unclaimed frontier lands, where they sight the land or are lost at sea.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getFrontierLands, type FrontierLand } from "./frontier";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { getNavalPower } from "./naval-power";
import { drawRulerName } from "./rulers";
import { recordSimulationEvent } from "./simulation-settings";
import { spendTreasury } from "./treasury";
import { getMesoById } from "./world-cache";
import type { WorldState } from "./world-state";

/** A voyage toward an unclaimed land. */
export interface Expedition {
  id: string;
  nationId: NationId;
  landId: string;
  /** Port the ships sailed from. */
  fromRegionId: MesoRegionId;
  launchedTick: number;
  arrivalTick: number;
  /** Name of the captain who leads the voyage. */
  captain: string;
}

/** Slow ticks between expedition reviews (about a season). */
export const EXPLORATION_INTERVAL = 9;

/** Lands a nation must be first to sight for each Age of Discovery headline. */
export const DISCOVERY_MILESTONE_STEP = 3;

/** Treasury cost of fitting out one expedition. */
export const EXPEDITION_COST = 4;

/** Days a voyage takes across none of the map and across all of it. */
export const VOYAGE_MIN_DAYS = 60;
export const VOYAGE_SPAN_DAYS = 540;

/**
 * Lists the ports a nation owns.
 *
 * @param world World to read.
 * @param nationId Owning nation.
 * @returns Ids of port districts held by the nation.
 */
export function getNationPorts(world: WorldState, nationId: NationId): MesoRegionId[] {
  const regions = getMesoById(world);
  const ports: MesoRegionId[] = [];
  for (const macro of world.macroRegions) {
    if (macro.nationId !== nationId) continue;
    for (const id of macro.mesoRegionIds) if (regions.get(id)?.building === "port") ports.push(id);
  }
  return ports;
}

/**
 * Finds the port closest to a land and the distance to it, as a share of the map width.
 *
 * @param world World to read.
 * @param ports Candidate ports.
 * @param land Land to reach.
 * @returns The nearest port and its distance, or undefined without ports.
 */
export function findNearestPort(world: WorldState, ports: readonly MesoRegionId[], land: FrontierLand): { portId: MesoRegionId; distance: number } | undefined {
  const regions = getMesoById(world);
  const target = regions.get(land.regionIds[0]!)?.center;
  if (!target) return undefined;
  let best: { portId: MesoRegionId; distance: number } | undefined;
  for (const id of ports) {
    const center = regions.get(id)?.center;
    if (!center) continue;
    const distance = Math.hypot(center.x - target.x, center.y - target.y) / Math.max(1, world.width);
    if (!best || distance < best.distance) best = { portId: id, distance };
  }
  return best;
}

/**
 * Computes where an expedition is on the map.
 *
 * @param world World to read.
 * @param expedition Voyage to place.
 * @returns Map coordinates and the share of the voyage completed.
 */
export function getExpeditionPosition(world: WorldState, expedition: Expedition): { x: number; y: number; progress: number } | undefined {
  const regions = getMesoById(world);
  const land = world.frontier?.lands.get(expedition.landId);
  const from = regions.get(expedition.fromRegionId)?.center;
  const to = land ? regions.get(land.regionIds[0]!)?.center : undefined;
  if (!from || !to) return undefined;
  const span = Math.max(1, expedition.arrivalTick - expedition.launchedTick);
  const progress = Math.min(1, Math.max(0, (world.time.fastTick - expedition.launchedTick) / span));
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress, progress };
}

/**
 * Computes the percent chance that a voyage is lost at sea.
 *
 * @param world World to read.
 * @param nationId Sponsor of the voyage.
 * @param distance Distance as a share of the map width.
 * @returns A percentage between 3 and 50.
 */
export function getExpeditionLossPercent(world: WorldState, nationId: NationId, distance: number): number {
  const escort = Math.min(3, getNavalPower(world, nationId)) * 5;
  const pirates = (world.piracy?.havens.size ?? 0) * 2;
  return Math.max(3, Math.min(50, Math.round(10 + 45 * distance - escort + pirates)));
}

function chooseTarget(world: WorldState, nationId: NationId, ports: readonly MesoRegionId[]): { land: FrontierLand; portId: MesoRegionId; distance: number } | undefined {
  let best: { land: FrontierLand; portId: MesoRegionId; distance: number } | undefined;
  for (const land of getFrontierLands(world)) {
    if (land.settledBy || land.discoveredBy.includes(nationId) || world.frontier!.expeditions.some((trip) => trip.landId === land.id && trip.nationId === nationId)) continue;
    const nearest = findNearestPort(world, ports, land);
    if (!nearest) continue;
    if (!best || nearest.distance < best.distance || (nearest.distance === best.distance && land.id < best.land.id)) best = { land, ...nearest };
  }
  return best;
}

function resolveExpedition(world: WorldState, expedition: Expedition, distance: number): void {
  const frontier = world.frontier!;
  const land = frontier.lands.get(expedition.landId);
  const roll = identityHash(`${world.worldSeed ?? 0}:${expedition.id}:fate`) % 100;
  if (!land || land.settledBy) return;
  if (roll < getExpeditionLossPercent(world, expedition.nationId, distance)) {
    recordSimulationEvent(world, { category: "military", nationIds: [expedition.nationId],
      message: `Expedition lost in ${expedition.nationId}: Captain ${expedition.captain} and the ships bound for the unknown coast vanished at sea.` });
    return;
  }
  const first = land.discoveredBy.length === 0;
  if (!land.discoveredBy.includes(expedition.nationId)) land.discoveredBy.push(expedition.nationId);
  if (first) {
    land.discoveredYear = Math.floor(world.time.fastTick / 365);
    recordSimulationEvent(world, { category: "military", nationIds: [expedition.nationId],
      message: `Land discovered in ${expedition.nationId}: Captain ${expedition.captain} sighted unclaimed ${land.name}.` });
    const firsts = getFrontierLands(world).filter((item) => item.discoveredBy[0] === expedition.nationId).length;
    const milestones = frontier.discoveryMilestones ??= new Map();
    if (firsts >= DISCOVERY_MILESTONE_STEP && firsts >= (milestones.get(expedition.nationId) ?? 0) + DISCOVERY_MILESTONE_STEP) {
      milestones.set(expedition.nationId, firsts);
      recordSimulationEvent(world, { category: "military", nationIds: [expedition.nationId],
        message: `Age of Discovery in ${expedition.nationId}: it has been first to sight ${firsts} unknown lands.` });
    }
  } else {
    recordSimulationEvent(world, { category: "military", nationIds: [expedition.nationId],
      message: `Expedition arrived in ${expedition.nationId}: Captain ${expedition.captain} reached ${land.name}, already known to others.` });
  }
}

/**
 * Lands arrivals and launches new expeditions once per season.
 *
 * @param world World to update.
 */
export function updateExploration(world: WorldState): void {
  const frontier = world.frontier;
  if (!frontier || world.time.slowTick % EXPLORATION_INTERVAL !== 0) return;
  const now = world.time.fastTick;
  const arrived = frontier.expeditions.filter((trip) => trip.arrivalTick <= now);
  if (arrived.length) {
    frontier.expeditions = frontier.expeditions.filter((trip) => trip.arrivalTick > now);
    for (const trip of arrived) {
      const land = frontier.lands.get(trip.landId);
      const from = getMesoById(world).get(trip.fromRegionId)?.center;
      const to = land ? getMesoById(world).get(land.regionIds[0]!)?.center : undefined;
      const distance = from && to ? Math.hypot(from.x - to.x, from.y - to.y) / Math.max(1, world.width) : 0.3;
      resolveExpedition(world, trip, distance);
    }
  }
  if (!getFrontierLands(world).some((land) => !land.settledBy)) return;
  for (const nation of world.nations) {
    if (!isNationActive(nation) || frontier.expeditions.some((trip) => trip.nationId === nation.id)) continue;
    const character = getNationCharacter(world, nation.id);
    const drive = character.aggression * 0.4 + character.innovation * 0.3 + (1 - character.thrift) * 0.3;
    const chance = 8 + Math.round(45 * drive);
    if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:explore:${world.time.slowTick}`) % 100 >= chance) continue;
    const ports = getNationPorts(world, nation.id);
    const target = ports.length ? chooseTarget(world, nation.id, ports) : undefined;
    if (!target || !spendTreasury(nation.treasury, "construction", EXPEDITION_COST)) continue;
    const id = `expedition-${frontier.nextNumber++}`;
    const days = Math.round(VOYAGE_MIN_DAYS + VOYAGE_SPAN_DAYS * Math.min(1, target.distance));
    frontier.expeditions.push({ id, nationId: nation.id, landId: target.land.id, fromRegionId: target.portId, launchedTick: now, arrivalTick: now + days,
      captain: drawRulerName(world, `${nation.id}:captain`, Number(id.slice(11))) });
  }
}
