// Measures each nation's sea power and names the nation that currently rules the waves.
import type { NationId } from "../worldgen/nation";
import { isNationActive } from "./nation-active";
import { recordSimulationEvent } from "./simulation-settings";
import { getUnitCombatStrength } from "./unit-strength";
import type { WorldState } from "./world-state";

/** Combat strength of one fresh warship, so that powers read as ship equivalents. */
export const SHIP_STRENGTH_UNIT = 700;

/** Ship equivalents a nation needs before it can hold supremacy. */
export const SUPREMACY_MIN_POWER = 2;

/** How many times stronger than the runner-up the leader must be to rule the waves. */
export const SUPREMACY_LEAD_RATIO = 1.3;

/** Years a holder keeps the title before it can change hands again. */
export const SUPREMACY_MIN_TENURE_YEARS = 3;

/** Slow ticks between supremacy reviews. */
export const SUPREMACY_REVIEW_INTERVAL = 18;

/** Nation holding naval supremacy and the in-world year it began. */
export interface NavalSupremacy {
  holderId: NationId | null;
  sinceYear: number;
}

/** Naval power cached for the slow tick it was computed in. */
const powerCache = new WeakMap<WorldState, { slowTick: number; fastTick: number; powers: Map<NationId, number> }>();

/**
 * Sums the warship strength of every nation, in ship equivalents.
 *
 * @param world World to read.
 * @returns Power by nation; nations without warships are absent.
 */
export function getNavalPowers(world: WorldState): Map<NationId, number> {
  const cached = powerCache.get(world);
  if (cached && cached.slowTick === world.time.slowTick && cached.fastTick === world.time.fastTick) return cached.powers;
  const powers = new Map<NationId, number>();
  for (const unit of world.units) {
    if (unit.domain !== "naval" || unit.type !== "CombatShip" || unit.manpower <= 0) continue;
    powers.set(unit.nationId, (powers.get(unit.nationId) ?? 0) + getUnitCombatStrength(unit) / SHIP_STRENGTH_UNIT);
  }
  powerCache.set(world, { slowTick: world.time.slowTick, fastTick: world.time.fastTick, powers });
  return powers;
}

/**
 * Returns the naval power of one nation.
 *
 * @param world World to read.
 * @param nationId Nation to measure.
 * @returns Warship strength in ship equivalents, zero without a fleet.
 */
export function getNavalPower(world: WorldState, nationId: NationId): number {
  return getNavalPowers(world).get(nationId) ?? 0;
}

/**
 * Ranks active nations by naval power.
 *
 * @param world World to read.
 * @returns Nations with a fleet, strongest first; ties break by id.
 */
export function rankNavalPowers(world: WorldState): { nationId: NationId; power: number }[] {
  const active = new Set(world.nations.filter(isNationActive).map((nation) => nation.id));
  return [...getNavalPowers(world)].filter(([id]) => active.has(id)).map(([nationId, power]) => ({ nationId, power }))
    .sort((a, b) => b.power - a.power || a.nationId.localeCompare(b.nationId));
}

/**
 * Finds the nation that rules the waves, if any.
 *
 * @param world World to read.
 * @returns The holder's id, or null when no fleet dominates.
 */
export function getNavalSupremacyHolder(world: WorldState): NationId | null {
  return world.navalSupremacy?.holderId ?? null;
}

/**
 * Reviews who holds naval supremacy and records a headline when it changes hands.
 *
 * @param world World to update.
 */
export function updateNavalSupremacy(world: WorldState): void {
  if (world.time.slowTick === 0 || world.time.slowTick % SUPREMACY_REVIEW_INTERVAL !== 0) return;
  const state = world.navalSupremacy ??= { holderId: null, sinceYear: 0 };
  const [first, second] = rankNavalPowers(world);
  let holder: NationId | null = null;
  if (first && first.power >= SUPREMACY_MIN_POWER && first.power >= (second?.power ?? 0) * SUPREMACY_LEAD_RATIO) holder = first.nationId;
  // The sitting holder keeps the title until it is clearly overtaken or its fleet shrinks away.
  if (state.holderId && holder === null) {
    const power = getNavalPower(world, state.holderId);
    const rival = first && first.nationId !== state.holderId ? first.power : (second?.power ?? 0);
    if (power >= SUPREMACY_MIN_POWER * 0.6 && power >= rival * 0.9 && world.nations.some((nation) => nation.id === state.holderId && isNationActive(nation))) return;
  }
  if (holder === state.holderId) return;
  const year = Math.floor(world.time.fastTick / 365);
  // A title that has just changed hands stays put for a while so that the headlines do not flap.
  if (state.holderId && year - state.sinceYear < SUPREMACY_MIN_TENURE_YEARS) return;
  const previous = state.holderId;
  state.holderId = holder;
  state.sinceYear = year;
  if (holder) recordSimulationEvent(world, { category: "military", nationIds: previous ? [holder, previous] : [holder],
    message: previous ? `Naval supremacy passed in ${holder}: it now rules the waves, taking the title from ${previous}.` : `Naval supremacy in ${holder}: its fleet now rules the waves.` });
  else if (previous) recordSimulationEvent(world, { category: "military", nationIds: [previous],
    message: `Naval supremacy lost in ${previous}: no fleet rules the waves any more.` });
}
