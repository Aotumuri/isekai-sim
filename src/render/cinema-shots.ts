// Chooses what the cinematic camera shows next: a headline, a threatened capital, a hot front, the giant or the whole world.
import { getNationBounds, type NationBounds } from "./view/camera-focus";
import { listFrontLinks, type FrontBox, type FrontLink } from "./front-links";
import { getLandRanking } from "../sim/land-ranking";
import { getOwnerByMesoId } from "../sim/world-cache";
import type { Vec2 } from "../utils/vector";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";

/** What a shot is about. */
export type ShotKind = "headline" | "capital" | "front" | "giant" | "spotlight" | "army" | "fleet" | "overview";

/** One camera shot. */
export interface CinemaShot {
  kind: ShotKind;
  /** Area to frame, in world coordinates. */
  box: NationBounds;
  /** Nations the shot is about, for the caption. */
  nationIds: NationId[];
  /** For front shots, how the war goes for the first nation (the attacker), from -1 to 1. */
  momentum?: number;
}

/** Memory of what was shown recently, so shots rotate instead of repeating. */
export interface ShotHistory {
  /** Number of shots chosen so far. */
  step: number;
  /** Centres of the latest shots. */
  recentCenters: Vec2[];
}

/** Creates an empty shot history. */
export function createShotHistory(): ShotHistory {
  return { step: 0, recentCenters: [] };
}

/** A group of nearby front links. */
export interface FrontCluster {
  box: FrontBox;
  count: number;
  links: FrontLink[];
}

/** Distance within which front links belong to the same stretch of the front. */
export const FRONT_CLUSTER_RADIUS = 160;
/** Least distance between the centres of two consecutive shots, relative to the map size, for a shot to count as new. */
const FRESH_DISTANCE = 120;
/** Number of past shot centres remembered. */
const REMEMBERED_SHOTS = 6;
/** Number of largest nations considered for spotlights. */
const SPOTLIGHT_POOL = 12;

/**
 * Groups front links into stretches of the front, busiest first.
 *
 * @param links All current links.
 * @param radius Distance within which a link joins an existing group.
 * @returns The groups, sorted by link count.
 */
export function clusterFrontLinks(links: readonly FrontLink[], radius: number): FrontCluster[] {
  const clusters: (FrontCluster & { sumX: number; sumY: number })[] = [];
  for (const link of links) {
    const x = (link.from.x + link.to.x) / 2;
    const y = (link.from.y + link.to.y) / 2;
    const home = clusters.find((cluster) => Math.hypot(cluster.sumX / cluster.links.length - x, cluster.sumY / cluster.links.length - y) <= radius);
    if (home) {
      home.links.push(link);
      home.sumX += x;
      home.sumY += y;
    } else clusters.push({ box: { minX: x, minY: y, maxX: x, maxY: y }, count: 0, links: [link], sumX: x, sumY: y });
  }
  return clusters.map((cluster) => {
    const points = cluster.links.flatMap((link) => [link.from, link.to]);
    const box = { minX: Math.min(...points.map((p) => p.x)), minY: Math.min(...points.map((p) => p.y)), maxX: Math.max(...points.map((p) => p.x)), maxY: Math.max(...points.map((p) => p.y)) };
    return { box, count: cluster.links.length, links: cluster.links };
  }).sort((a, b) => b.count - a.count);
}

/**
 * Frames the capitals that touch an enemy district.
 *
 * @param world World to read.
 * @param links Current front links.
 * @returns A shot around a threatened capital, or null when none is threatened.
 */
export function findThreatenedCapital(world: WorldState, links: readonly FrontLink[], avoid: readonly Vec2[] = []): CinemaShot | null {
  const ownerByMesoId = getOwnerByMesoId(world);
  const centerById = new Map(world.mesoRegions.map((region) => [region.id, region.center]));
  for (const nation of world.nations) {
    const capitalId = nation.capitalMesoId;
    if (!capitalId || ownerByMesoId.get(capitalId) !== nation.id) continue;
    const center = centerById.get(capitalId);
    if (!center || avoid.some((point) => Math.hypot(point.x - center.x, point.y - center.y) < FRESH_DISTANCE)) continue;
    const isNear = (point: Vec2) => Math.hypot(point.x - center.x, point.y - center.y) < FRONT_CLUSTER_RADIUS * 0.6;
    const threats = links.filter((link) => isNear(link.from) || isNear(link.to));
    if (!threats.length) continue;
    const half = FRONT_CLUSTER_RADIUS * 0.5;
    return { kind: "capital", box: { minX: center.x - half, minY: center.y - half, maxX: center.x + half, maxY: center.y + half }, nationIds: [nation.id] };
  }
  return null;
}

/**
 * Frames everything that is owned.
 *
 * @param world World to read.
 * @returns The box around all owned districts, or null when nothing is owned.
 */
export function getWorldBounds(world: WorldState): NationBounds | null {
  const owned = getOwnerByMesoId(world);
  let bounds: NationBounds | null = null;
  for (const region of world.mesoRegions) {
    if (!owned.has(region.id)) continue;
    const { x, y } = region.center;
    bounds = bounds ? { minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y), maxX: Math.max(bounds.maxX, x), maxY: Math.max(bounds.maxY, y) } : { minX: x, minY: y, maxX: x, maxY: y };
  }
  return bounds;
}

/**
 * Chooses the next shot of the idle tour. The tour alternates between fronts, capitals, the largest nation and
 * the whole world, falling back to the next option when one has nothing to show.
 *
 * @param world World to read.
 * @param history Memory of recent shots; updated with the chosen one.
 * @returns The shot, or null when the world has nothing to show.
 */
export function chooseTourShot(world: WorldState, history: ShotHistory): CinemaShot | null {
  const links = listFrontLinks(world);
  const fresh = (box: NationBounds) => {
    const x = (box.minX + box.maxX) / 2;
    const y = (box.minY + box.maxY) / 2;
    return !history.recentCenters.some((point) => Math.hypot(point.x - x, point.y - y) < FRESH_DISTANCE);
  };
  const front = (): CinemaShot | null => {
    const cluster = clusterFrontLinks(links, FRONT_CLUSTER_RADIUS).find((candidate) => fresh(candidate.box));
    if (!cluster) return null;
    const pad = 40;
    const box = { minX: cluster.box.minX - pad, minY: cluster.box.minY - pad, maxX: cluster.box.maxX + pad, maxY: cluster.box.maxY + pad };
    const lead = cluster.links[0]!;
    const momentum = cluster.links.reduce((sum, link) => sum + link.momentum, 0) / cluster.links.length;
    return { kind: "front", box, nationIds: [lead.fromNationId, lead.toNationId], momentum };
  };
  const capital = () => findThreatenedCapital(world, links, history.recentCenters);
  const giant = (): CinemaShot | null => {
    const top = getLandRanking(world, 1)[0];
    const box = top ? getNationBounds(world, top.nationId) : null;
    return top && box && fresh(box) ? { kind: "giant", box, nationIds: [top.nationId] } : null;
  };
  // The strongest column on the march, by land or sea.
  const marching = (domain: "land" | "naval"): CinemaShot | null => {
    const strengthByRegion = new Map<string, { nationId: NationId; power: number }>();
    for (const unit of world.units) {
      if (unit.domain !== domain || !unit.moveTargetId) continue;
      const entry = strengthByRegion.get(unit.regionId) ?? { nationId: unit.nationId, power: 0 };
      entry.power += unit.combatPower * Math.max(1, unit.manpower);
      strengthByRegion.set(unit.regionId, entry);
    }
    const ranked = [...strengthByRegion].sort((a, b) => b[1].power - a[1].power);
    for (const [regionId, entry] of ranked) {
      const center = world.mesoRegions.find((region) => region.id === regionId)?.center;
      if (!center) continue;
      const half = FRONT_CLUSTER_RADIUS * 0.4;
      const box = { minX: center.x - half, minY: center.y - half, maxX: center.x + half, maxY: center.y + half };
      if (fresh(box)) return { kind: domain === "land" ? "army" : "fleet", box, nationIds: [entry.nationId] };
    }
    return null;
  };
  const army = () => marching("land");
  const fleet = () => marching("naval");
  // Peacetime variety: visit the other large nations one by one.
  const spotlight = (): CinemaShot | null => {
    for (const entry of getLandRanking(world, SPOTLIGHT_POOL).slice(1)) {
      const box = getNationBounds(world, entry.nationId);
      if (box && fresh(box)) return { kind: "spotlight", box, nationIds: [entry.nationId] };
    }
    return null;
  };
  const overview = (): CinemaShot | null => {
    const box = getWorldBounds(world);
    return box ? { kind: "overview", box, nationIds: [] } : null;
  };
  // One cycle of the tour, each step with a preferred and a backup choice; the overview comes up once per cycle.
  const cycle = [[front, capital], [spotlight, capital], [giant, overview], [army, front], [fleet, spotlight]] as const;
  const options = cycle[history.step % cycle.length]!;
  const shot = [...options, front, capital, army, fleet, spotlight, giant, overview].map((choose) => choose()).find((candidate): candidate is CinemaShot => candidate !== null) ?? null;
  history.step += 1;
  if (shot) rememberShot(history, shot);
  return shot;
}

/**
 * Remembers a shot's centre so the tour does not return to it immediately.
 *
 * @param history History to update.
 * @param shot Shot that was shown.
 */
export function rememberShot(history: ShotHistory, shot: CinemaShot): void {
  if (shot.kind === "overview") return;
  history.recentCenters.push({ x: (shot.box.minX + shot.box.maxX) / 2, y: (shot.box.minY + shot.box.maxY) / 2 });
  if (history.recentCenters.length > REMEMBERED_SHOTS) history.recentCenters.shift();
}
