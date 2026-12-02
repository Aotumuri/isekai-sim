// Summarizes how turbulent the world is as a single level for observation displays.
import { isNationActive } from "./nation-active";
import type { WorldState } from "./world-state";

/** Named tension bands, from quiet to world war. */
export type TensionBand = "calm" | "uneasy" | "warring" | "world-war";

/** The world's current tension. */
export interface WorldTension {
  /** Score from 0 to 100. */
  score: number;
  band: TensionBand;
}

/**
 * Converts a tension score into its band.
 *
 * @param score Score from 0 to 100.
 * @returns The band the score falls into.
 */
export function getTensionBand(score: number): TensionBand {
  if (score < 10) return "calm";
  if (score < 30) return "uneasy";
  if (score < 60) return "warring";
  return "world-war";
}

/**
 * Measures world tension from the share of nations at war and the number of open diplomatic crises.
 *
 * @param world World to read.
 * @returns A score from 0 to 100 and its band.
 */
export function getWorldTension(world: WorldState): WorldTension {
  const active = new Set(world.nations.filter(isNationActive).map((nation) => nation.id as string));
  if (!active.size) return { score: 0, band: "calm" };
  const fighting = new Set<string>();
  for (const war of world.wars) {
    if (war.isTest) continue;
    if (active.has(war.aggressorId)) fighting.add(war.aggressorId);
    if (active.has(war.defenderId)) fighting.add(war.defenderId);
  }
  let crises = 0;
  for (const relation of world.diplomacy?.relations.values() ?? []) if (relation.crisis) crises += 1;
  const raw = (fighting.size / active.size) * 1.5 + (crises / active.size) * 0.5;
  const score = Math.round(Math.min(1, raw) * 100);
  return { score, band: getTensionBand(score) };
}
