// Lets an empire or other great realm shed its most distant province to a breakaway state when a disputed succession shakes the throne.
import { getWeatherYear } from "./harvest-weather";
import { recognizeBreakawayState } from "./breakaway-recognition";
import { EMPIRE_LAND_SHARE, getGovernmentForm } from "./government-forms";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { foundBreakawayNation } from "./nation-founding";
import type { NationRuntime } from "./nation-runtime";
import { establishRevolutionaryGovernment } from "./politics";
import { recordSimulationEvent } from "./simulation-settings";
import { declareWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Share of disputed empire successions (percent) that tear a province away. */
export const FRAGMENTATION_PERCENT = 45;

/** Unrest pressure at which a great realm may fall apart without a succession crisis, and the yearly chance (percent). */
export const REALM_FRAGMENTATION_UNREST = 50;
export const REALM_FRAGMENTATION_PERCENT = 25;

/** Domestic unrest pressure the loss adds to the empire. */
export const FRAGMENTATION_UNREST = 15;

/**
 * Picks the empire's province whose districts lie farthest from the capital and are free of occupation.
 *
 * @param world World to read.
 * @param empire The empire losing a province.
 * @returns Land district ids of that province, or an empty list when none can leave.
 */
export function pickBreakawayDistricts(world: WorldState, empire: NationRuntime): NationRuntime["capitalMesoId"][] {
  const regions = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const capital = regions.get(empire.capitalMesoId);
  if (!capital) return [];
  let best: { ids: NationRuntime["capitalMesoId"][]; distance: number } | undefined;
  for (const macro of world.macroRegions) {
    if (macro.nationId !== empire.id || macro.mesoRegionIds.includes(empire.capitalMesoId)) continue;
    const ids = macro.mesoRegionIds.filter((id) => regions.get(id)?.type === "land" && !world.occupation.mesoById.has(id));
    if (!ids.length) continue;
    const center = regions.get(ids[0]!)!.center;
    const distance = Math.hypot(center.x - capital.center.x, center.y - capital.center.y);
    if (!best || distance > best.distance) best = { ids, distance };
  }
  return best?.ids ?? [];
}

/**
 * Tells whether a nation holds an empire-sized share of all land, whatever its form of government.
 *
 * @param world World to read.
 * @param nation Nation to test.
 * @returns True for a great realm that can fall apart.
 */
export function isGreatRealm(world: WorldState, nation: NationRuntime): boolean {
  if (getGovernmentForm(world, nation) === "federation" || nation.macroRegionIds.length < 3) return false;
  const total = world.nations.reduce((sum, item) => isNationActive(item) ? sum + item.macroRegionIds.length : sum, 0);
  return total > 0 && nation.macroRegionIds.length / total >= EMPIRE_LAND_SHARE;
}

/**
 * Lets a great realm in deep unrest lose its farthest province even without a succession crisis.
 *
 * @param world World to update.
 * @param nation Nation to review.
 * @returns True when a province broke away.
 */
export function reviewRealmUnrest(world: WorldState, nation: NationRuntime): boolean {
  const pressure = world.domesticUnrest?.byNationId.get(nation.id)?.pressure ?? 0;
  return pressure >= REALM_FRAGMENTATION_UNREST && fragmentEmpire(world, nation, REALM_FRAGMENTATION_PERCENT);
}

/**
 * After a disputed succession, may split an empire: its farthest province breaks away and fights for independence.
 *
 * @param world World to update.
 * @param empire Nation whose throne is disputed.
 * @param percent Chance (percent) that a province breaks away.
 * @returns True when a province broke away.
 */
export function fragmentEmpire(world: WorldState, empire: NationRuntime, percent = FRAGMENTATION_PERCENT): boolean {
  if (!isGreatRealm(world, empire)) return false;
  if (identityHash(`${world.worldSeed ?? 0}:${empire.id}:fragment:${getWeatherYear(world)}`) % 100 >= percent) return false;
  const districts = pickBreakawayDistricts(world, empire);
  const nation = districts.length ? foundBreakawayNation(world, empire, districts) : null;
  if (!nation) return false;
  establishRevolutionaryGovernment(world, empire, nation);
  const unrest = world.domesticUnrest?.byNationId.get(empire.id);
  if (unrest) unrest.pressure = Math.min(100, unrest.pressure + FRAGMENTATION_UNREST);
  recordSimulationEvent(world, { category: "politics", nationIds: [empire.id, nation.id],
    message: `Empire fragments in ${empire.id}: ${districts.length} districts break away as ${nation.id}.` });
  recognizeBreakawayState(world, empire, nation);
  const war = declareWar(world.wars, nation.id, empire.id, world.time.fastTick);
  if (war) war.cause = "succession";
  return true;
}
