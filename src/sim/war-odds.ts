// Estimates how a war between two nations would go, counting the research gap and what can cross the sea.
import { getFleetTransportCapacity } from "./unit-capabilities";
import { getSideTechTier, getTechGapEdge } from "./tech-gap";
import { getUnitCombatStrength } from "./unit-strength";
import { getAdjacentNationPairs } from "./world-cache";
import type { UnitState } from "./unit";
import type { WorldState } from "./world-state";
import type { NationId } from "../worldgen/nation";

/** Waves a transport pool is assumed to ferry over the course of a war. */
export const SEALIFT_WAVES = 3;
/** Least share of its army an overseas attacker is assumed to bring, since it can build transports. */
export const MINIMUM_SEALIFT_SHARE = 0.35;

/** Per-day summary of each nation's land army. */
interface ArmySummary {
  strength: number;
  tier: number;
  landUnits: number;
  transportCapacity: number;
}

const summaryCache = new WeakMap<WorldState, { tick: number; byNation: Map<NationId, ArmySummary> }>();

/**
 * Ratio of the attacker's usable land strength to the defender's.
 *
 * Both sides are scaled by the combat edge their research lead gives in battle. An attacker with no land
 * border can only bring what its transports can ferry over a few waves.
 *
 * @param world World to read.
 * @param attackerId Nation considering war.
 * @param defenderId Nation it would attack.
 * @returns Effective strength ratio; above 1 favours the attacker.
 */
export function getEffectiveStrengthRatio(world: WorldState, attackerId: NationId, defenderId: NationId): number {
  const attacker = getArmySummary(world, attackerId);
  const defender = getArmySummary(world, defenderId);
  return attacker.strength * getWarOddsModifier(world, attackerId, defenderId) / Math.max(1, defender.strength);
}

/**
 * Factor by which the research gap and the sealift limit scale a raw land strength ratio.
 *
 * @param world World to read.
 * @param attackerId Nation considering war.
 * @param defenderId Nation it would attack.
 * @returns Multiplier for attacker strength over defender strength.
 */
export function getWarOddsModifier(world: WorldState, attackerId: NationId, defenderId: NationId): number {
  const attacker = getArmySummary(world, attackerId);
  const defender = getArmySummary(world, defenderId);
  const attackerEdge = Math.sqrt(getTechGapEdge(attacker.tier, defender.tier));
  const defenderEdge = Math.sqrt(getTechGapEdge(defender.tier, attacker.tier));
  const overland = getAdjacentNationPairs(world).some(([a, b]) =>
    (a === attackerId && b === defenderId) || (a === defenderId && b === attackerId));
  const share = overland ? 1 : getSealiftShare(attacker);
  return attackerEdge * share / defenderEdge;
}

/**
 * Share of an army its transports can carry over the assumed waves.
 *
 * @param army The army to rate.
 */
function getSealiftShare(army: ArmySummary): number {
  if (army.landUnits === 0) return 0;
  return Math.min(1, Math.max(MINIMUM_SEALIFT_SHARE, army.transportCapacity * SEALIFT_WAVES / army.landUnits));
}

/** Summarizes a nation's army once per day. */
function getArmySummary(world: WorldState, nationId: NationId): ArmySummary {
  let cache = summaryCache.get(world);
  if (!cache || cache.tick !== world.time.fastTick) {
    cache = { tick: world.time.fastTick, byNation: new Map() };
    summaryCache.set(world, cache);
  }
  const cached = cache.byNation.get(nationId);
  if (cached) return cached;
  const land: UnitState[] = [];
  const transports: UnitState[] = [];
  for (const unit of world.units) {
    if (unit.nationId !== nationId || unit.manpower <= 0 || unit.org <= 0) continue;
    if (unit.domain === "land") land.push(unit);
    else if (unit.type === "TransportShip") transports.push(unit);
  }
  const summary = {
    strength: land.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0),
    tier: getSideTechTier(land),
    landUnits: land.length,
    transportCapacity: getFleetTransportCapacity(transports),
  };
  cache.byNation.set(nationId, summary);
  return summary;
}
