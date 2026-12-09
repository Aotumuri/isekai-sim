// Relics: some nations guard a sacred relic in their capital; whoever takes the capital carries the relic home and gains prestige.
import { getDomesticUnrest } from "./domestic-unrest";
import { getNationName, identityHash } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Share of nations (percent) that start with a relic. */
export const RELIC_PERCENT = 50;

/** Cash and unrest relief the new holder gains, and the unrest the old holder suffers. */
export const RELIC_CASH = 100;
export const RELIC_HOLDER_RELIEF = 5;
export const RELIC_LOSER_SHOCK = 5;

/** Names a relic may bear. */
export const RELIC_NAMES = ["Sunstone", "Crown of Ash", "Bell of Dawn", "Iron Throne", "Moon Chalice", "Sword of Oaths"] as const;

/**
 * Returns the origin nations whose relics a nation currently holds.
 *
 * @param world World to read.
 * @param nationId Holder to look up.
 * @returns Origin nation ids, sorted.
 */
export function getHeldRelics(world: WorldState, nationId: NationId): NationId[] {
  const holders = world.relicHolders ??= new Map();
  const seed = world.worldSeed ?? 0;
  return world.nations.filter((origin) => (holders.get(origin.id) ?? (identityHash(`${seed}:relic:${origin.id}`) % 100 < RELIC_PERCENT ? origin.id : null)) === nationId)
    .map((origin) => origin.id).sort();
}

/**
 * Moves every relic held by a fallen capital's nation to its conqueror.
 *
 * @param world World to update.
 * @param fallenId Nation whose capital fell.
 * @param conquerorId Nation that took the capital.
 * @returns Number of relics captured.
 */
export function captureRelics(world: WorldState, fallenId: NationId, conquerorId: NationId): number {
  if (fallenId === conquerorId) return 0;
  const taken = getHeldRelics(world, fallenId);
  if (!taken.length) return 0;
  const holders = world.relicHolders!, seed = world.worldSeed ?? 0;
  const conqueror = world.nations.find((nation) => nation.id === conquerorId);
  for (const origin of taken) {
    holders.set(origin, conquerorId);
    const name = RELIC_NAMES[identityHash(`${seed}:relic-name:${origin}`) % RELIC_NAMES.length]!;
    if (conqueror?.treasury) conqueror.treasury.balance += RELIC_CASH;
    const gain = getDomesticUnrest(world, conquerorId);
    gain.pressure = Math.max(0, gain.pressure - RELIC_HOLDER_RELIEF);
    const loss = getDomesticUnrest(world, fallenId);
    loss.pressure = Math.min(100, loss.pressure + RELIC_LOSER_SHOCK);
    world.relicCaptureCount = (world.relicCaptureCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "military", nationIds: [conquerorId, fallenId],
      message: `Relic captured: ${getNationName(world, conquerorId)} carries off the ${name} of ${getNationName(world, origin)}.` });
  }
  return taken.length;
}
