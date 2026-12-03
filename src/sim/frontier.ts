// Carves unclaimed frontier lands out of the generated map and keeps their records (names, who has sighted them, who has settled them).
import { connectedRegionGroups } from "./peace-borders";
import { identityHash } from "./nation-identity";
import type { MacroRegion } from "../worldgen/macro-region";
import type { MesoRegion, MesoRegionId } from "../worldgen/meso-region";
import type { Nation, NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";
import type { Colony } from "./colonies";
import type { Expedition } from "./exploration";

/** A stretch of land that no nation has claimed yet. */
export interface FrontierLand {
  id: string;
  name: string;
  regionIds: MesoRegionId[];
  /** Nations whose expeditions have sighted this land, in discovery order. */
  discoveredBy: NationId[];
  /** Nation whose colony now holds the land, once settled. */
  settledBy?: NationId;
  /** Native resistance to settlers, from 0 (empty land) to 1 (fierce defenders). */
  nativeStrength: number;
  /** Yearly trade value a colony here is worth, from 1 (poor) to 5 (rich). */
  richness: number;
  /** In-world year the land was first sighted. */
  discoveredYear?: number;
}

/** Frontier lands of a world, by id. */
export interface FrontierState {
  lands: Map<string, FrontierLand>;
  /** Voyages under way. */
  expeditions: Expedition[];
  /** Colonies founded on frontier lands, by id. */
  colonies: Map<string, Colony>;
  /** Ordinal for the next expedition or colony id. */
  nextNumber: number;
  /** Slow tick before which a nation will not retry a land where its settlers failed, keyed by nation and land. */
  settleCooldown?: Map<string, number>;
  /** In-world year each nation's colonial unrest was last announced, so a restless empire is not announced colony by colony. */
  unrestAnnounced?: Map<NationId, number>;
  /** Recent named sea battles, newest last, for the map to flash. */
  seaBattles?: { seaId: MesoRegionId; tick: number; winnerId: NationId }[];
  /** Last in-world year warships were commissioned. */
  lastProgramYear?: number;
  /** Lands each nation was first to sight when its last discovery headline ran. */
  discoveryMilestones?: Map<NationId, number>;
  /** Last in-world year colonies were reviewed. */
  lastColonyYear?: number;
}

/** A cluster picked at map generation, before it has a name. */
export interface FrontierCluster {
  regionIds: MesoRegionId[];
}

/** Share of the land the generator tries to leave unclaimed (nationless islands count toward it). */
export const FRONTIER_LAND_SHARE = 0.02;

/** Most districts one named frontier land may span when a nationless island is split. */
export const FRONTIER_ISLAND_SPLIT = 10;

/** Fewest and most frontier regions a world is given. */
export const FRONTIER_MIN_REGIONS = 2;
export const FRONTIER_MAX_REGIONS = 48;

/** Largest share of one nation's land that may be left unclaimed. */
export const FRONTIER_MAX_NATION_SHARE = 0.15;

const LAND_FIRST = ["Aur", "Bel", "Cor", "Dra", "Eld", "Fen", "Gal", "Hel", "Ith", "Jor", "Kal", "Lum", "Mer", "Nor", "Ost", "Pol", "Quin", "Rhun", "Sar", "Tal", "Ura", "Val", "Wyn", "Xan", "Yar", "Zeph"];
const LAND_SECOND = ["land", "ia", "mar", "ora", "ven", "holm", "ness", "stead", "reach", "thule"];

/**
 * Draws the name of a frontier land deterministically.
 *
 * @param seed World seed.
 * @param index Ordinal of the land within the world.
 * @returns A Latin-alphabet place name.
 */
export function drawFrontierName(seed: number, index: number): string {
  const hash = identityHash(`${seed}:frontier:${index}`);
  return `${LAND_FIRST[hash % LAND_FIRST.length]}${LAND_SECOND[(hash >>> 8) % LAND_SECOND.length]}`;
}

/** Map pieces the generator hands to the frontier designation. */
export interface FrontierMap {
  mesoRegions: MesoRegion[];
  macroRegions: MacroRegion[];
  nations: Nation[];
}

// Groups land districts that have no owner into connected lands, splitting large islands into pieces of at most FRONTIER_ISLAND_SPLIT.
function findNationlessLands(regions: readonly MesoRegion[], owners: ReadonlyMap<MesoRegionId, NationId>): FrontierCluster[] {
  const wild = new Map(regions.filter((region) => region.type !== "sea" && !owners.has(region.id)).map((region) => [region.id, region]));
  const seen = new Set<MesoRegionId>();
  const clusters: FrontierCluster[] = [];
  for (const start of [...wild.keys()].sort()) {
    if (seen.has(start)) continue;
    const order: MesoRegionId[] = [start];
    seen.add(start);
    for (let i = 0; i < order.length; i++) {
      for (const next of wild.get(order[i]!)!.neighbors) if (wild.has(next.id) && !seen.has(next.id)) { seen.add(next.id); order.push(next.id); }
    }
    for (let from = 0; from < order.length; from += FRONTIER_ISLAND_SPLIT) clusters.push({ regionIds: order.slice(from, from + FRONTIER_ISLAND_SPLIT) });
  }
  return clusters;
}

/**
 * Leaves some coastal, unbuilt border districts unclaimed so that nations have somewhere to explore and settle.
 *
 * Districts are removed from their owner's non-core provinces; the owner keeps one connected land mass and loses at most a small share.
 *
 * @param map Generated map; its macro regions and nations are edited in place.
 * @param seed World seed driving the choice.
 * @returns The unclaimed clusters.
 */
export function designateFrontier(map: FrontierMap, seed: number): FrontierCluster[] {
  const regions = new Map(map.mesoRegions.map((region) => [region.id, region]));
  const neighbors = new Map(map.mesoRegions.map((region) => [region.id, region.neighbors.map((neighbor) => neighbor.id)]));
  const owners = new Map<MesoRegionId, NationId>();
  const macroByRegion = new Map<MesoRegionId, MacroRegion>();
  for (const macro of map.macroRegions) for (const id of macro.mesoRegionIds) { owners.set(id, macro.nationId); macroByRegion.set(id, macro); }
  const landTotals = new Map<NationId, number>();
  for (const owner of owners.values()) landTotals.set(owner, (landTotals.get(owner) ?? 0) + 1);
  const landCount = owners.size;
  const target = Math.max(FRONTIER_MIN_REGIONS, Math.min(FRONTIER_MAX_REGIONS, Math.round(landCount * FRONTIER_LAND_SHARE)));

  const isCoastal = (id: MesoRegionId) => (neighbors.get(id) ?? []).some((next) => regions.get(next)?.type === "sea");
  const isFree = (id: MesoRegionId) => {
    const region = regions.get(id);
    const macro = macroByRegion.get(id);
    return !!region && region.type !== "sea" && region.building === null && !!macro && !macro.isCore && owners.has(id);
  };
  const taken = new Set<MesoRegionId>();
  const clusters: FrontierCluster[] = [];
  let total = 0;
  // Islands that no nation was generated on are lands in their own right.
  for (const cluster of findNationlessLands(map.mesoRegions, owners)) {
    clusters.push(cluster);
    total += cluster.regionIds.length;
    for (const id of cluster.regionIds) taken.add(id);
  }
  const removedByNation = new Map<NationId, number>();

  const canRemove = (id: MesoRegionId, owner: NationId) => {
    if (taken.has(id) || !isFree(id) || owners.get(id) !== owner) return false;
    const limit = Math.max(1, Math.floor((landTotals.get(owner) ?? 0) * FRONTIER_MAX_NATION_SHARE));
    return (removedByNation.get(owner) ?? 0) < limit;
  };
  // The owner must not be split into more land masses than it already has.
  const componentCounts = new Map<NationId, number>();
  const countComponents = (owner: NationId, without?: MesoRegionId) => {
    const held = new Set([...owners].filter(([region, holder]) => holder === owner && !taken.has(region) && region !== without).map(([region]) => region));
    return held.size ? connectedRegionGroups(held, neighbors).length : 0;
  };
  const keepsConnected = (id: MesoRegionId, owner: NationId) => {
    if (!componentCounts.has(owner)) componentCounts.set(owner, countComponents(owner));
    const after = countComponents(owner, id);
    if (after === 0 || after > componentCounts.get(owner)!) return false;
    componentCounts.set(owner, after);
    return true;
  };

  const candidates = [...owners.keys()].filter((id) => isFree(id) && isCoastal(id))
    .sort((a, b) => identityHash(`${seed}:frontier-pick:${a}`) - identityHash(`${seed}:frontier-pick:${b}`));
  for (const seedId of candidates) {
    if (total >= target) break;
    const owner = owners.get(seedId)!;
    if (!canRemove(seedId, owner) || !keepsConnected(seedId, owner)) continue;
    // Keep separate lands apart so that each reads as its own place.
    if ((neighbors.get(seedId) ?? []).some((next) => taken.has(next))) continue;
    const size = 1 + identityHash(`${seed}:frontier-size:${seedId}`) % 3;
    const cluster: MesoRegionId[] = [seedId];
    taken.add(seedId); removedByNation.set(owner, (removedByNation.get(owner) ?? 0) + 1);
    for (let i = 0; i < cluster.length && cluster.length < size; i++) {
      for (const next of neighbors.get(cluster[i]!) ?? []) {
        if (cluster.length >= size || !canRemove(next, owner) || !keepsConnected(next, owner)) continue;
        cluster.push(next); taken.add(next); removedByNation.set(owner, (removedByNation.get(owner) ?? 0) + 1);
      }
    }
    clusters.push({ regionIds: cluster });
    total += cluster.length;
  }

  for (const macro of map.macroRegions) macro.mesoRegionIds = macro.mesoRegionIds.filter((id) => !taken.has(id));
  const emptied = new Set(map.macroRegions.filter((macro) => !macro.mesoRegionIds.length).map((macro) => macro.id));
  if (emptied.size) {
    map.macroRegions.splice(0, map.macroRegions.length, ...map.macroRegions.filter((macro) => !emptied.has(macro.id)));
    for (const nation of map.nations) nation.macroRegionIds = nation.macroRegionIds.filter((id) => !emptied.has(id));
  }
  return clusters;
}

/**
 * Names the generated clusters and rolls their natives and riches.
 *
 * @param clusters Clusters returned by designateFrontier.
 * @param seed World seed.
 * @returns The frontier state of a fresh world.
 */
export function createFrontierState(clusters: readonly FrontierCluster[], seed: number): FrontierState {
  const lands = new Map<string, FrontierLand>();
  const usedNames = new Set<string>();
  clusters.forEach((cluster, index) => {
    let name = drawFrontierName(seed, index);
    for (let attempt = 1; usedNames.has(name); attempt++) name = drawFrontierName(seed, index + attempt * 97);
    usedNames.add(name);
    const hash = identityHash(`${seed}:frontier-traits:${index}`);
    const id = `frontier-${index}`;
    lands.set(id, { id, name, regionIds: [...cluster.regionIds], discoveredBy: [],
      nativeStrength: Math.round((0.1 + (hash % 70) / 100) * 100) / 100, richness: 1 + (hash >>> 8) % 5 });
  });
  return { lands, expeditions: [], colonies: new Map(), nextNumber: 0 };
}

/**
 * Lists the frontier lands of a world.
 *
 * @param world World to read.
 * @returns Every frontier land, settled or not.
 */
export function getFrontierLands(world: WorldState): FrontierLand[] {
  return [...(world.frontier?.lands.values() ?? [])];
}

/**
 * Finds the frontier land that contains a district.
 *
 * @param world World to read.
 * @param regionId District to look up.
 * @returns The land, or undefined when the district is not frontier.
 */
export function findFrontierLand(world: WorldState, regionId: MesoRegionId): FrontierLand | undefined {
  return getFrontierLands(world).find((land) => land.regionIds.includes(regionId));
}

/**
 * Tells whether a frontier land has been claimed by a colony.
 *
 * @param land Land to check.
 * @returns True once a nation holds it.
 */
export function isFrontierSettled(land: FrontierLand): boolean {
  return land.settledBy !== undefined;
}
