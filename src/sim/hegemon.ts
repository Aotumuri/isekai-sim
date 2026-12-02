// Detects a runaway hegemon: a nation holding a dominant share of all active land.
import type { NationId } from "../worldgen/nation";
import type { NationRuntime } from "./nation-runtime";

/** Land share above which the largest nation frightens everyone else. */
export const HEGEMON_LAND_SHARE = 0.3;

/** Opinion bonus two lesser nations feel toward each other while a hegemon exists. */
export const HEGEMON_FEAR_OPINION = 10;

/**
 * Finds a nation holding at least HEGEMON_LAND_SHARE of all active land.
 *
 * @param nations Active nations.
 * @returns The hegemon id, or null when no nation is that dominant.
 */
export function findHegemon(nations: readonly NationRuntime[]): NationId | null {
  const total = nations.reduce((sum, nation) => sum + nation.macroRegionIds.length, 0);
  if (!total || nations.length < 4) return null;
  const top = nations.reduce((best, nation) => nation.macroRegionIds.length > best.macroRegionIds.length ? nation : best);
  return top.macroRegionIds.length / total >= HEGEMON_LAND_SHARE ? top.id : null;
}
