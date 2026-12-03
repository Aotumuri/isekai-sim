// Splits the nations of a great war into two opposing blocs so observers can follow the sides.
import { isNationActive } from "./nation-active";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Fewest belligerents and nations per bloc for a war to count as a bloc war. */
export const BLOC_WAR_MIN_BELLIGERENTS = 5;
export const BLOC_MIN_MEMBERS = 2;

/** Smallest ratio of the smaller bloc to the larger; lopsided dogpiles on one victim are not bloc wars. */
export const BLOC_MIN_BALANCE = 0.4;

/** One side of a great war. */
export interface WarBloc {
  /** The largest member, which names the bloc. */
  leaderId: NationId;
  memberIds: NationId[];
}

/** The two opposing blocs of a great war. */
export interface WarBlocs {
  blocs: [WarBloc, WarBloc];
}

/**
 * Colours the war graph into two sides, starting from the largest belligerent, and reports them when both are real blocs.
 *
 * @param world World to read.
 * @returns The two blocs, or null when no war is large enough to have blocs.
 */
export function getWarBlocs(world: WorldState): WarBlocs | null {
  const active = new Map(world.nations.filter(isNationActive).map((nation) => [nation.id, nation] as const));
  const edges = new Map<NationId, NationId[]>();
  for (const war of world.wars) {
    if (war.isTest || !active.has(war.nationAId) || !active.has(war.nationBId)) continue;
    edges.set(war.nationAId, [...(edges.get(war.nationAId) ?? []), war.nationBId]);
    edges.set(war.nationBId, [...(edges.get(war.nationBId) ?? []), war.nationAId]);
  }
  const land = (id: NationId) => active.get(id)?.macroRegionIds.length ?? 0;
  const order = [...edges.keys()].sort((a, b) => land(b) - land(a) || a.localeCompare(b));
  // Only the largest connected cluster of wars can be a bloc war; unrelated wars stay out of it.
  let best: Map<NationId, 0 | 1> | null = null;
  const seen = new Set<NationId>();
  for (const start of order) {
    if (seen.has(start)) continue;
    const side = new Map<NationId, 0 | 1>([[start, 0]]);
    const queue = [start];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]!;
      for (const next of edges.get(current) ?? []) {
        if (side.has(next)) continue;
        side.set(next, side.get(current) === 0 ? 1 : 0);
        queue.push(next);
      }
    }
    for (const id of side.keys()) seen.add(id);
    if (!best || side.size > best.size) best = side;
  }
  if (!best || best.size < BLOC_WAR_MIN_BELLIGERENTS) return null;
  const members: [NationId[], NationId[]] = [[], []];
  for (const id of order) if (best.has(id)) members[best.get(id)!].push(id);
  const [small, large] = members[0].length <= members[1].length ? [members[0], members[1]] : [members[1], members[0]];
  if (small.length < BLOC_MIN_MEMBERS || small.length / large.length < BLOC_MIN_BALANCE) return null;
  return { blocs: [{ leaderId: members[0][0]!, memberIds: members[0] }, { leaderId: members[1][0]!, memberIds: members[1] }] };
}
