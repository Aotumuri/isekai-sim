// Lets an empire shed its most distant province to a breakaway state when a disputed succession shakes the throne.
import { getWeatherYear } from "./harvest-weather";
import { getGovernmentForm } from "./government-forms";
import { identityHash } from "./nation-identity";
import { foundBreakawayNation } from "./nation-founding";
import type { NationRuntime } from "./nation-runtime";
import { establishRevolutionaryGovernment } from "./politics";
import { recordSimulationEvent } from "./simulation-settings";
import { declareWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Share of disputed empire successions (percent) that tear a province away. */
export const FRAGMENTATION_PERCENT = 45;

/** Domestic unrest pressure the loss adds to the empire. */
export const FRAGMENTATION_UNREST = 15;

/**
 * Picks the empire's province whose districts lie farthest from the capital and are free of occupation.
 *
 * @param world World to read.
 * @param empire The empire losing a province.
 * @returns Land district ids of that province, or an empty list when none can leave.
 */
function pickBreakawayDistricts(world: WorldState, empire: NationRuntime): NationRuntime["capitalMesoId"][] {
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
 * After a disputed succession, may split an empire: its farthest province breaks away and fights for independence.
 *
 * @param world World to update.
 * @param empire Nation whose throne is disputed.
 * @returns True when a province broke away.
 */
export function fragmentEmpire(world: WorldState, empire: NationRuntime): boolean {
  if (getGovernmentForm(world, empire) !== "empire" || empire.macroRegionIds.length < 3) return false;
  if (identityHash(`${world.worldSeed ?? 0}:${empire.id}:fragment:${getWeatherYear(world)}`) % 100 >= FRAGMENTATION_PERCENT) return false;
  const districts = pickBreakawayDistricts(world, empire);
  const nation = districts.length ? foundBreakawayNation(world, empire, districts) : null;
  if (!nation) return false;
  establishRevolutionaryGovernment(world, empire, nation);
  const unrest = world.domesticUnrest?.byNationId.get(empire.id);
  if (unrest) unrest.pressure = Math.min(100, unrest.pressure + FRAGMENTATION_UNREST);
  recordSimulationEvent(world, { category: "politics", nationIds: [empire.id, nation.id],
    message: `Empire fragments in ${empire.id}: ${districts.length} districts break away as ${nation.id}.` });
  const war = declareWar(world.wars, nation.id, empire.id, world.time.fastTick);
  if (war) war.cause = "succession";
  return true;
}
