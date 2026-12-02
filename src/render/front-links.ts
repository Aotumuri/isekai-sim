// Finds the pairs of neighbouring districts held by nations at war, which the front-line animation draws.
import { buildWarAdjacency, isAtWar } from "../sim/war-state";
import { getOwnerByMesoId } from "../sim/world-cache";
import type { Vec2 } from "../utils/vector";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";

/** One contact between two districts of enemy nations. */
export interface FrontLink {
  /** Centre of the district on the attacking side. */
  from: Vec2;
  /** Centre of the district on the defending side. */
  to: Vec2;
  /** Nation holding the `from` district. */
  fromNationId: NationId;
  /** Nation holding the `to` district. */
  toNationId: NationId;
  /** How the war is going for the attacker, from -1 (losing ground) to 1 (winning), judged by occupied districts. */
  momentum: number;
}

/** Cache keyed by the world revisions that can change the front. */
interface FrontLinkCache {
  key: string;
  links: FrontLink[];
}

const cacheByWorld = new WeakMap<WorldState, FrontLinkCache>();

/**
 * Lists every contact between enemy districts; occupation counts as holding.
 * Each link points from the war's aggressor side to the defender side.
 *
 * @param world World to read.
 * @returns The links; the array is cached until territory, occupation or the war list changes.
 */
export function listFrontLinks(world: WorldState): readonly FrontLink[] {
  const key = `${world.territoryVersion}|${world.occupation.version}|${world.wars.map((war) => war.id).join(",")}`;
  const cached = cacheByWorld.get(world);
  if (cached?.key === key) return cached.links;
  const adjacency = buildWarAdjacency(world.wars.filter((war) => !war.isTest));
  const ownerByMesoId = getOwnerByMesoId(world);
  const holderOf = (id: (typeof world.mesoRegions)[number]["id"]) => world.occupation.mesoById.get(id) ?? ownerByMesoId.get(id);
  const regionById = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const links: FrontLink[] = [];
  // Districts each nation holds in enemy hands, keyed "occupier>owner".
  const heldCounts = new Map<string, number>();
  for (const [mesoId, occupier] of world.occupation.mesoById) {
    const owner = ownerByMesoId.get(mesoId);
    if (owner && owner !== occupier) heldCounts.set(`${occupier}>${owner}`, (heldCounts.get(`${occupier}>${owner}`) ?? 0) + 1);
  }
  const momentumOf = (aggressor: NationId, defender: NationId): number => {
    const gained = heldCounts.get(`${aggressor}>${defender}`) ?? 0;
    const lost = heldCounts.get(`${defender}>${aggressor}`) ?? 0;
    return gained + lost === 0 ? 0 : (gained - lost) / (gained + lost + 2);
  };
  if (adjacency.size > 0) {
    for (const region of world.mesoRegions) {
      const holder = holderOf(region.id);
      if (!holder || !adjacency.has(holder)) continue;
      for (const neighbor of region.neighbors) {
        // Each pair is visited from both ends; keep the one whose id sorts first.
        if (neighbor.id < region.id) continue;
        const other = holderOf(neighbor.id);
        const target = regionById.get(neighbor.id);
        if (!other || !target || !isAtWar(holder, other, adjacency)) continue;
        const aggressorIsHolder = world.wars.some((war) => war.aggressorId === holder && war.defenderId === other);
        links.push(aggressorIsHolder
          ? { from: region.center, to: target.center, fromNationId: holder, toNationId: other, momentum: momentumOf(holder, other) }
          : { from: target.center, to: region.center, fromNationId: other, toNationId: holder, momentum: momentumOf(other, holder) });
      }
    }
  }
  cacheByWorld.set(world, { key, links });
  return links;
}

/** Axis-aligned box in world coordinates. */
export interface FrontBox { minX: number; minY: number; maxX: number; maxY: number }

/**
 * Finds the busiest stretch of the front: the links that lie close to the densest link.
 *
 * @param links All current links.
 * @param radius Distance within which links count as the same stretch.
 * @returns The box around that stretch with its link count, or null when there is no front.
 */
export function findHottestFront(links: readonly FrontLink[], radius: number): { box: FrontBox; count: number; links: readonly FrontLink[] } | null {
  if (!links.length) return null;
  const mid = (link: FrontLink): Vec2 => ({ x: (link.from.x + link.to.x) / 2, y: (link.from.y + link.to.y) / 2 });
  let best: FrontLink[] = [];
  for (const link of links) {
    const centre = mid(link);
    const near = links.filter((other) => { const point = mid(other); return Math.hypot(point.x - centre.x, point.y - centre.y) <= radius; });
    if (near.length > best.length) best = near;
  }
  const points = best.flatMap((link) => [link.from, link.to]);
  return {
    box: { minX: Math.min(...points.map((p) => p.x)), minY: Math.min(...points.map((p) => p.y)), maxX: Math.max(...points.map((p) => p.x)), maxY: Math.max(...points.map((p) => p.y)) },
    count: best.length,
    links: best,
  };
}
