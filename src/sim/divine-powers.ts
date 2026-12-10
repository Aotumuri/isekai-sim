// Lets an outside observer act as a god: strike or bless a nation, stir or calm its people, or end its ruler's life.
import { recordDivineEvent } from "./divine-log";
import { applyFamineDeaths, collectFoodDistricts } from "./food-supply";
import { EARTHQUAKE_MORTALITY, EARTHQUAKE_REPAIR_COST, EPIDEMIC_MORTALITY, GOLDEN_AGE_CASH, GOLDEN_AGE_UNREST_RELIEF, getWeatherYear, LOCUST_STOCK_LOSS } from "./harvest-weather";
import { EQUIPMENT_FAMILIES, FAMILY_RESEARCH_BRANCHES, getResearchPortfolio } from "./research";
import { fastTicksToDays } from "./time";
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { getDiplomacyState, getRelation } from "./diplomacy";
import { TREATY_DURATION_SLOW_TICKS } from "./diplomatic-time";
import { findWar } from "./war-state";
import { startDecreedWar, startDiplomaticWar } from "./diplomatic-crises";
import { concludePeace } from "./diplomatic-peace";
import { getAdjacentNationPairs } from "./world-cache";
import { paintDistrictWeather, type DistrictWeatherKind } from "./district-weather";
import { recordEpidemic } from "./outbreaks";
import { raiseDistrict, sinkDistrict } from "./terrain-edits";
import { foundBreakawayNation } from "./nation-founding";
import { transferTerritories } from "./territory-transfer";
import { getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import { dominantGroup, POPULATION_DIMENSIONS } from "./regional-population";
import { installHeir } from "./rulers";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Every power a god can use on a nation. */
export const DIVINE_POWERS = ["plague", "earthquake", "locusts", "golden-age", "bounty", "unrest", "calm", "smite-ruler", "incite-war", "peace", "enlighten"] as const;

/** One divine power key. */
export type DivinePower = (typeof DIVINE_POWERS)[number];

/** Domestic unrest pressure that stirring or calming a people moves. */
export const DIVINE_UNREST_SHIFT = 30;

/** Grain a bounty adds, in years of the nation's harvest. */
export const BOUNTY_HARVEST_YEARS = 1;

/** Research levels an enlightenment adds to every branch of every equipment program. */
export const ENLIGHTEN_LEVELS = 3;

/** Share of heirs (percent) disputed after a ruler is smitten. */
export const SMITE_DISPUTE_PERCENT = 50;

/**
 * Tells whether a nation can be the target of divine powers.
 *
 * @param world World to read.
 * @param nationId Nation to test.
 * @returns True when the nation is still on the map.
 */
export function canInvokeDivinePower(world: WorldState, nationId: NationId): boolean {
  return world.nations.some((nation) => nation.id === nationId && isNationActive(nation));
}

function shiftUnrest(world: WorldState, nationId: NationId, delta: number): void {
  const unrest = world.domesticUnrest?.byNationId.get(nationId);
  if (unrest) unrest.pressure = Math.max(0, Math.min(100, unrest.pressure + delta));
}

/**
 * Invokes a divine power on a nation and records it in the chronicle.
 *
 * @param world World to change.
 * @param nationId Nation the power falls upon.
 * @param power Power to invoke.
 * @returns True when the power took effect; false when it cannot apply.
 */
export function invokeDivinePower(world: WorldState, nationId: NationId, power: DivinePower): boolean {
  const nation = world.nations.find((item) => item.id === nationId);
  if (!nation || !isNationActive(nation)) return false;
  const districts = collectFoodDistricts(world).get(nationId)?.ids ?? [];
  const note = (message: string) => recordDivineEvent(world, { category: "politics", nationIds: [nationId], message });
  const mourn = (mortality: number) => {
    applyFamineDeaths(world, districts, mortality);
    world.populationRevision = (world.populationRevision ?? 0) + 1;
  };
  switch (power) {
    case "plague":
      mourn(EPIDEMIC_MORTALITY);
      recordEpidemic(world, nationId);
      note(`Divine plague in ${nationId}: the gods send a sickness that takes ${Math.round(EPIDEMIC_MORTALITY * 100)}% of the population.`);
      return true;
    case "earthquake":
      mourn(EARTHQUAKE_MORTALITY);
      if (nation.treasury) nation.treasury.balance = Math.max(0, nation.treasury.balance - EARTHQUAKE_REPAIR_COST);
      note(`Divine earthquake in ${nationId}: the ground splits, ${Math.round(EARTHQUAKE_MORTALITY * 100)}% of the population dies and repairs cost ${EARTHQUAKE_REPAIR_COST} cash.`);
      return true;
    case "locusts":
      if (nation.food) nation.food.stock *= 1 - LOCUST_STOCK_LOSS;
      note(`Divine locusts in ${nationId}: a swarm devours ${Math.round(LOCUST_STOCK_LOSS * 100)}% of the grain reserve.`);
      return true;
    case "golden-age":
      if (nation.treasury) nation.treasury.balance += GOLDEN_AGE_CASH;
      shiftUnrest(world, nationId, -GOLDEN_AGE_UNREST_RELIEF);
      note(`Divine golden age in ${nationId}: the gods smile, unrest eases and ${GOLDEN_AGE_CASH} cash fills the treasury.`);
      return true;
    case "bounty":
      if (nation.food) nation.food.stock += nation.food.harvest * BOUNTY_HARVEST_YEARS;
      note(`Divine bounty in ${nationId}: the granaries overflow with a miraculous harvest.`);
      return true;
    case "unrest":
      shiftUnrest(world, nationId, DIVINE_UNREST_SHIFT);
      note(`Divine discontent in ${nationId}: whispers of rebellion spread among the people.`);
      return true;
    case "calm":
      shiftUnrest(world, nationId, -DIVINE_UNREST_SHIFT);
      note(`Divine peace in ${nationId}: a calm descends upon the people.`);
      return true;
    case "incite-war": {
      // The nation turns on the neighbor that likes it least.
      const neighbors = getAdjacentNationPairs(world)
        .map(([a, b]) => (a === nationId ? b : b === nationId ? a : null))
        .filter((id): id is NationId => id !== null && canInvokeDivinePower(world, id))
        .sort((x, y) => getRelation(world, nationId, x).opinion - getRelation(world, nationId, y).opinion);
      for (const targetId of neighbors) {
        if (startDiplomaticWar(world, nationId, targetId) || startDiplomaticWar(world, nationId, targetId, "trade-dispute")) {
          note(`Divine war in ${nationId}: the gods whisper of vengeance and ${nationId} marches on ${targetId}.`);
          return true;
        }
      }
      return false;
    }
    case "peace": {
      const wars = world.wars.filter((war) => war.nationAId === nationId || war.nationBId === nationId);
      if (!wars.length) return false;
      for (const war of wars) concludePeace(world, war.nationAId, war.nationBId, "divine intervention");
      note(`Divine peace treaty in ${nationId}: the gods end every war the nation fights.`);
      return true;
    }
    case "enlighten":
      for (const family of EQUIPMENT_FAMILIES) {
        const program = getResearchPortfolio(world, nationId, family);
        for (const branch of FAMILY_RESEARCH_BRANCHES[family]) program.levels[branch] += ENLIGHTEN_LEVELS;
      }
      note(`Divine enlightenment in ${nationId}: the gods reveal secrets of war and craft, raising every research branch by ${ENLIGHTEN_LEVELS} levels.`);
      return true;
    case "smite-ruler": {
      const ruler = nation.ruler;
      if (!ruler) return false;
      note(`Ruler smitten in ${nationId}: ${ruler.name} is struck down by the gods.`);
      installHeir(world, nation, getWeatherYear(world), SMITE_DISPUTE_PERCENT);
      return true;
    }
  }
}

/** Every tool a god can apply to one clicked district of the map. */
export const DISTRICT_TOOLS = ["meteor", "flood", "wildfire", "blessing", "annex", "found-nation", "settle", "sink", "raise", "volcano", "city", "ally", "marry", "declare-war", "drought", "rain", "blizzard"] as const;

/** One district tool key. */
export type DistrictTool = (typeof DISTRICT_TOOLS)[number];

/** Share of a district's people each destructive tool kills, and the growth a blessing brings. */
export const DISTRICT_TOOL_MORTALITY: Readonly<Record<"meteor" | "flood" | "wildfire" | "volcano", number>> = { meteor: 0.35, flood: 0.15, wildfire: 0.1, volcano: 0.25 };
export const BLESSING_GROWTH = 0.15;

/** Share of a district's people replaced by settlers of the selected nation's majority group. */
export const SETTLER_SHARE = 0.3;

function paintWeather(world: WorldState, districtId: MesoRegionId, kind: DistrictWeatherKind): boolean {
  const meso = world.mesoRegions.find((region) => region.id === districtId);
  if (!meso || meso.type === "sea") return false;
  paintDistrictWeather(world, districtId, kind);
  const ownerId = getOwnerByMesoId(world).get(districtId);
  recordDivineEvent(world, { category: "politics", nationIds: ownerId ? [ownerId] : [],
    message: kind === "drought" ? `Painted drought in ${ownerId ?? "the wilds"}: the sun scorches a district for a year.`
      : kind === "rain" ? `Painted rain in ${ownerId ?? "the wilds"}: gentle rains soak a district for a year.`
        : `Painted blizzard in ${ownerId ?? "the wilds"}: snow buries a district for a year.` });
  return true;
}

function decreeBetweenNations(world: WorldState, districtId: MesoRegionId, tool: "ally" | "marry" | "declare-war", sourceId?: NationId | null): boolean {
  const targetId = getOwnerByMesoId(world).get(districtId);
  if (!sourceId || !targetId || sourceId === targetId || !canInvokeDivinePower(world, sourceId) || !canInvokeDivinePower(world, targetId)) return false;
  if (tool === "declare-war") return startDecreedWar(world, sourceId, targetId);
  if (findWar(world.wars, sourceId, targetId)) return false;
  const type = tool === "ally" ? "alliance" : "dynastic";
  const relation = getRelation(world, sourceId, targetId);
  relation.crisis = null;
  relation.opinion = Math.max(relation.opinion, 60);
  relation.trust = Math.max(relation.trust, 60);
  relation.tension = 0;
  relation.treaties = relation.treaties.filter((treaty) => treaty.type !== type);
  relation.treaties.push({ type, expiresAtSlowTick: world.time.slowTick + TREATY_DURATION_SLOW_TICKS[type] });
  getDiplomacyState(world).treatiesSigned += 1;
  recordDivineEvent(world, { category: "diplomacy", nationIds: [sourceId, targetId],
    message: tool === "ally" ? `Alliance decreed: ${sourceId} and ${targetId} are bound together.` : `Marriage decreed: the houses of ${sourceId} and ${targetId} are wed.` });
  return true;
}

/**
 * Applies a district tool to one district of the map and records it in the chronicle.
 *
 * @param world World to change.
 * @param districtId District the tool is applied to.
 * @param tool Tool to apply.
 * @param targetNationId Nation that receives the district for the annex tool.
 * @returns True when the tool took effect.
 */
export function useDistrictTool(world: WorldState, districtId: MesoRegionId, tool: DistrictTool, targetNationId?: NationId | null): boolean {
  if (tool === "ally" || tool === "marry" || tool === "declare-war") return decreeBetweenNations(world, districtId, tool, targetNationId);
  if (tool === "drought" || tool === "rain" || tool === "blizzard") return paintWeather(world, districtId, tool);
  if (tool === "raise") return raiseDistrict(world, districtId);
  if (tool === "sink") return sinkDistrict(world, districtId);
  const ownerId = getOwnerByMesoId(world).get(districtId);
  const owner = world.nations.find((nation) => nation.id === ownerId);
  if (!owner || !isNationActive(owner)) return false;
  const note = (message: string, extra: NationId[] = []) => recordDivineEvent(world, { category: "politics", nationIds: [owner.id, ...extra], message });
  switch (tool) {
    case "meteor":
    case "flood":
    case "wildfire":
    case "volcano": {
      const mortality = DISTRICT_TOOL_MORTALITY[tool];
      applyFamineDeaths(world, [districtId], mortality);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      const pct = Math.round(mortality * 100);
      note(tool === "meteor" ? `Meteor strike in ${owner.id}: a meteor falls on a district and ${pct}% of its people die.`
        : tool === "flood" ? `Flood in ${owner.id}: the waters swallow a district and ${pct}% of its people drown.`
          : tool === "volcano" ? `Volcano in ${owner.id}: a mountain erupts over a district and ${pct}% of its people are buried.`
            : `Wildfire in ${owner.id}: flames sweep a district and ${pct}% of its people perish.`);
      return true;
    }
    case "blessing": {
      const population = world.regionalPopulations?.get(districtId);
      if (!population) return false;
      population.size *= 1 + BLESSING_GROWTH;
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      note(`Blessing in ${owner.id}: a district flourishes and its people grow by ${Math.round(BLESSING_GROWTH * 100)}%.`);
      return true;
    }
    case "city": {
      const meso = world.mesoRegions.find((region) => region.id === districtId);
      if (!meso || meso.type !== "land" || meso.building) return false;
      meso.building = "city";
      world.buildingVersion++;
      note(`City founded in ${owner.id}: a new city rises in a district.`);
      return true;
    }
    case "settle": {
      const population = world.regionalPopulations?.get(districtId);
      const homeland = world.regionalPopulations?.get(world.nations.find((nation) => nation.id === targetNationId)?.capitalMesoId as MesoRegionId);
      if (!population || !homeland || targetNationId === owner.id) return false;
      for (const dimension of POPULATION_DIMENSIONS) {
        const groups = population[dimension];
        const moved = groups.reduce((sum, value) => sum + value, 0) * SETTLER_SHARE;
        for (let index = 0; index < groups.length; index++) groups[index]! *= 1 - SETTLER_SHARE;
        groups[dominantGroup(homeland[dimension])]! += moved;
      }
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      note(`Settlers arrive in ${owner.id}: people of ${targetNationId} fill a district.`, [targetNationId!]);
      return true;
    }
    case "annex": {
      const target = world.nations.find((nation) => nation.id === targetNationId);
      if (!target || target.id === owner.id || !isNationActive(target)) return false;
      if (!transferTerritories(world, [{ from: owner.id, to: target.id, regionIds: [districtId] }], "unilateral")) return false;
      note(`Land moved in ${owner.id}: a district is handed to ${target.id}.`, [target.id]);
      return true;
    }
    case "found-nation": {
      const founded = foundBreakawayNation(world, owner, [districtId]);
      if (!founded) return false;
      note(`Nation raised in ${owner.id}: ${founded.id} rises from a single district.`, [founded.id]);
      return true;
    }
  }
}

/** Days between random interventions while chaos is on. */
export const CHAOS_INTERVAL_DAYS = 120;

/** What one random intervention did, so the interface can show it. */
export interface ChaosStrike {
  districtId?: MesoRegionId;
  tool?: DistrictTool;
}

/**
 * Switches random interventions on or off; it is off by default so a world left alone stays untouched.
 *
 * @param world World to change.
 * @param enabled Whether random interventions should fire.
 */
export function setChaos(world: WorldState, enabled: boolean): void {
  world.chaos = { enabled, nextDay: fastTicksToDays(world.time.fastTick) + CHAOS_INTERVAL_DAYS };
}

/**
 * Fires a random intervention when chaos is on and its time has come; the pick is deterministic in the world seed.
 *
 * @param world World to change.
 * @returns The strike that was made, or null.
 */
export function runChaos(world: WorldState): ChaosStrike | null {
  const chaos = world.chaos;
  const day = fastTicksToDays(world.time.fastTick);
  if (!chaos?.enabled || day < chaos.nextDay) return null;
  chaos.nextDay = day + CHAOS_INTERVAL_DAYS;
  const roll = identityHash(`${world.worldSeed ?? 0}:chaos:${Math.floor(day)}`);
  const lands = [...getOwnerByMesoId(world)].map(([id]) => id).sort();
  if (!lands.length) return null;
  const districtId = lands[roll % lands.length]!;
  const tools = ["meteor", "flood", "wildfire", "volcano", "blessing", "city"] as const;
  const tool = tools[(roll >>> 8) % tools.length]!;
  return useDistrictTool(world, districtId, tool) ? { districtId, tool } : null;
}
