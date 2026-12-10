// Relics: some nations guard a sacred relic in their capital; whoever takes the capital carries the relic home and gains prestige.
import { getRelation } from "./diplomacy";
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { recordEventMark } from "./outbreaks";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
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

/** Yearly chance (percent) that a friendly holder returns a captured relic, and the opinion the gesture earns. */
export const RELIC_RETURN_PERCENT = 4;
export const RELIC_RETURN_MIN_OPINION = 20;
export const RELIC_RETURN_OPINION = 15;

/** Grievance a relic held by a non-friend adds each year toward its holder. */
export const RELIC_GRIEVANCE_PER_YEAR = 2;

/**
 * Once a year lets holders who now like the relic's origin hand it back as a gift.
 *
 * @param world World to update.
 */
export function updateRelicReturns(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.relicHolders?.size) return;
  const year = getWeatherYear(world);
  if (world.relicReturnYear === year) return;
  world.relicReturnYear = year;
  const seed = world.worldSeed ?? 0;
  for (const [origin, holder] of [...world.relicHolders].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (origin === holder) continue;
    const origNation = world.nations.find((nation) => nation.id === origin), holdNation = world.nations.find((nation) => nation.id === holder);
    if (!origNation || !holdNation || !isNationActive(origNation) || !isNationActive(holdNation)) continue;
    const relation = getRelation(world, origin, holder);
    // A relic kept by someone who is not a friend festers as a grievance.
    if (relation.opinion < RELIC_RETURN_MIN_OPINION) relation.grievance = Math.min(100, relation.grievance + RELIC_GRIEVANCE_PER_YEAR);
    if (relation.opinion < RELIC_RETURN_MIN_OPINION || identityHash(`${seed}:relic-return:${origin}:${year}`) % 100 >= RELIC_RETURN_PERCENT) continue;
    world.relicHolders.set(origin, origin);
    relation.opinion = Math.min(100, relation.opinion + RELIC_RETURN_OPINION);
    world.relicReturnCount = (world.relicReturnCount ?? 0) + 1;
    recordEventMark(world, { kind: "treaty", fromId: holdNation.capitalMesoId, toId: origNation.capitalMesoId });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [holder, origin],
      message: `Relic returned: ${getNationName(world, holder)} gives back the relic of ${getNationName(world, origin)} as a gesture of friendship.` });
  }
}

/** Chance (percent) that a royal marriage comes with a relic as the bride's dowry. */
export const RELIC_DOWRY_PERCENT = 35;

/**
 * Lets the proposer of a royal marriage give one of its relics to the partner as a dowry.
 *
 * @param world World to update.
 * @param giverId Nation sending the bride.
 * @param receiverId Nation receiving her.
 * @returns True when a relic changed hands.
 */
export function giveRelicDowry(world: WorldState, giverId: NationId, receiverId: NationId): boolean {
  const held = getHeldRelics(world, giverId);
  const seed = world.worldSeed ?? 0;
  if (!held.length || identityHash(`${seed}:relic-dowry:${giverId}:${receiverId}:${world.time.slowTick}`) % 100 >= RELIC_DOWRY_PERCENT) return false;
  const origin = held[0]!;
  world.relicHolders!.set(origin, receiverId);
  const name = RELIC_NAMES[identityHash(`${seed}:relic-name:${origin}`) % RELIC_NAMES.length]!;
  world.relicDowryCount = (world.relicDowryCount ?? 0) + 1;
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [giverId, receiverId],
    message: `Relic dowry: ${getNationName(world, giverId)} sends the ${name} of ${getNationName(world, origin)} to ${getNationName(world, receiverId)} with the royal bride.` });
  return true;
}
