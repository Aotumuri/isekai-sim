// Founds a new nation from districts that a parent nation loses, moving a share of its stores and giving it a starting garrison.
import { WORLD_BALANCE } from "../data/balance";
import { createNationId } from "../worldgen/nation";
import type { MesoRegionId } from "../worldgen/meso-region";
import { createDefaultUnit } from "./create-units";
import { splitFoodSupply } from "./food-supply";
import { createNationResourceFlow, createNationResources, type NationRuntime } from "./nation-runtime";
import { nextScheduledTickRange } from "./schedule";
import { splitTreasury } from "./treasury";
import { transferTerritories } from "./territory-transfer";
import { createUnitId } from "./unit";
import type { WorldState } from "./world-state";

/**
 * Splits the given districts off a nation as a brand-new nation, without any war or event.
 *
 * @param world World to update.
 * @param owner Nation losing the districts; must keep its capital and at least one district.
 * @param land Land districts owned by the owner that form the new nation.
 * @returns The founded nation, or null when the transfer is not possible.
 */
export function foundBreakawayNation(world: WorldState, owner: NationRuntime, land: MesoRegionId[]): NationRuntime | null {
  if (!land.length || land.includes(owner.capitalMesoId)) return null;
  const regions = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const capitalId = land.find((id) => regions.get(id)?.building === "city") ?? land[0]!;
  const newId = createNationId(world.nations.length);
  const ownerLand = world.mesoRegions.filter((region) => region.type !== "sea" && world.macroRegions.some((macro) => macro.nationId === owner.id && macro.mesoRegionIds.includes(region.id))).length;
  const share = Math.max(0.05, Math.min(0.4, land.length / Math.max(1, ownerLand)));
  const unitRange = WORLD_BALANCE.production.unitSlowTickRange, declareRange = WORLD_BALANCE.war.declare.slowTickRange;
  const resources = createNationResources();
  for (const key of ["steel", "fuel", "manpower", "weapons"] as const) {
    const taken = Math.floor(owner.resources[key] * share);
    owner.resources[key] = Math.max(0, owner.resources[key] - taken);
    resources[key] = taken;
  }
  const nation: NationRuntime = {
    id: newId, capitalMesoId: capitalId, macroRegionIds: [],
    unitRoles: { defenseUnitIds: [], occupationUnitIds: [] }, capitalFallCount: 0, surrenderScore: 0, initialUnitCount: 2,
    initialCityCount: 1, warCooperation: WORLD_BALANCE.war.cooperation.max, warCooperationBoost: 0,
    resources, treasury: splitTreasury(owner.treasury, share), food: splitFoodSupply(owner.food, share),
    resourceFlow: createNationResourceFlow(),
    nextUnitProductionTick: unitRange.min > 0 && unitRange.max > 0 ? nextScheduledTickRange(world.time.slowTick, unitRange.min, unitRange.max, world.simRng) : Number.POSITIVE_INFINITY,
    nextWarDeclarationTick: declareRange.min > 0 && declareRange.max > 0 ? nextScheduledTickRange(world.time.slowTick, declareRange.min, declareRange.max, world.simRng) : Number.POSITIVE_INFINITY,
  };
  
  if (!transferTerritories(world, [{ from: owner.id, to: newId, regionIds: land }], "unilateral", { nation, occupationSponsor: owner.id })) return null;
  for (let i = 0; i < 2; i++) world.units.push(createDefaultUnit(createUnitId(world.unitIdCounter++), newId, capitalId));
  for (const id of land) world.annexations?.delete(id);
  return nation;
}
