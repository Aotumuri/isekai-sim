import { IRRIGATION_MULTIPLIER } from "./irrigation";
import { RATION_POLICIES, type RationPolicy } from "./ration-policy";
import { collectSubjectFoodLevies } from "./subject-food-levy";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { annexedOutputFactor } from "./annexation";
import { isNationActive } from "./nation-active";
import { POPULATION_DIMENSIONS } from "./regional-population";
import { recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";
import { abandonCity, foundBoomtown } from "./boomtowns";
import { recordEpidemic, recordEventMark } from "./outbreaks";
import { getDistrictWeatherFactor } from "./district-weather";
import { EPIDEMIC_MORTALITY, getHarvestWeather, getWeatherYear, EARTHQUAKE_MORTALITY, EARTHQUAKE_REPAIR_COST, ERUPTION_MORTALITY, getVolcanicWinterFactor, hasEruption, getWonderHarvestFactor, GOLD_RUSH_CASH, GOLDEN_AGE_CASH, GOLDEN_AGE_UNREST_RELIEF, HARVEST_WEATHER_FACTORS, hasEarthquake, hasEpidemic, hasGoldenAge, hasGoldRush, hasLocustSwarm, LOCUST_STOCK_LOSS } from "./harvest-weather";
import { sendDisasterRelief } from "./disaster-relief";
import { daysToSlowTicks, slowTicksToDays } from "./time";

export const FOOD_INTERVAL = daysToSlowTicks(100);
export const FAMINE_THRESHOLD = 3;
export const foodStorageLimit = (demand: number, level = 0): number => 20 + demand * (18 + 6 * level);

export interface NationalFoodSupply {
  stock: number;
  harvest: number;
  levy?: number;
  demand: number;
  rationCoverage: number;
  protectGrainExports?: boolean;
  storageLevel?: number;
  asylum?: boolean;
  refugeesReceived?: number;
  rationPolicy?: RationPolicy;
  reserveWarning?: boolean;
  shortageCycles: number;
  deaths: number;
  /** In-world year whose weather was last announced. */
  weatherYear?: number;
}

interface FoodDistricts {
  ids: MesoRegionId[];
  harvest: number;
  demand: number;
}

export function collectFoodDistricts(world: WorldState): Map<NationId, FoodDistricts> {
  const totals = new Map<NationId, FoodDistricts>();
  for (const [id, owner] of getOwnerByMesoId(world)) {
    const population = world.regionalPopulations?.get(id);
    if (!population) continue;
    const total = totals.get(owner) ?? { ids: [], harvest: 0, demand: 0 };
    total.ids.push(id);
    total.demand += population.size * 0.5;
    const occupier = world.occupation.mesoById.get(id);
    if (!occupier || occupier === owner) {
      total.harvest += (world.agriculturalLand?.get(id)?.harvest ?? 0) * annexedOutputFactor(world, owner, id) *
        (world.irrigatedDistricts?.has(id) ? IRRIGATION_MULTIPLIER : 1) * getDistrictWeatherFactor(world, id);
    }
    totals.set(owner, total);
  }
  return totals;
}

export function foodReserveDays(food: NationalFoodSupply): number {
  const ration = RATION_POLICIES[food.rationPolicy ?? "normal"];
  const deficit = food.demand * ration - food.harvest - (food.levy ?? 0);
  return deficit > 0 ? Math.floor(food.stock / deficit * slowTicksToDays(FOOD_INTERVAL)) : Infinity;
}

function updateReserveWarning(world: WorldState, id: NationId, food: NationalFoodSupply): void {
  const days = foodReserveDays(food);
  if (food.reserveWarning && days >= 1200) food.reserveWarning = false;
  if (food.reserveWarning || days > 600 || food.shortageCycles >= FAMINE_THRESHOLD) return;
  food.reserveWarning = true;
  recordSimulationEvent(world, { category: "politics", nationIds: [id],
    message: `${id}'s grain reserve will last about ${days} more days at current harvest and ration levels.` });
}

export function applyFamineDeaths(world: WorldState, districts: MesoRegionId[], mortality: number): number {
  let deaths = 0;
  for (const id of districts) {
    const population = world.regionalPopulations?.get(id);
    if (!population) continue;
    deaths += population.size * mortality;
    population.size *= 1 - mortality;
    for (const dimension of POPULATION_DIMENSIONS) {
      population[dimension] = population[dimension].map((count) => count * (1 - mortality));
    }
  }
  return deaths;
}

export function updateFoodSupply(world: WorldState): void {
  if (world.settings?.foodEnabled === false || !world.agriculturalLand || world.time.slowTick % FOOD_INTERVAL !== 0 ||
    world.lastFoodTick === world.time.slowTick) return;
  world.lastFoodTick = world.time.slowTick;
  const totals = collectFoodDistricts(world);
  const levies = collectSubjectFoodLevies(world, totals);
  for (const nation of world.nations) {
    const districts = totals.get(nation.id);
    if (!districts || !isNationActive(nation)) continue;
    const { demand, ids } = districts;
    const year = getWeatherYear(world);
    const weather = getHarvestWeather(world, nation.id, year);
    const harvest = districts.harvest * HARVEST_WEATHER_FACTORS[weather] * getWonderHarvestFactor(nation) * getVolcanicWinterFactor(world, nation.id, year);
    const food = nation.food ??= { stock: demand * (world.time.slowTick === 0 ? 12 : 0), harvest, demand,
      rationCoverage: 1, shortageCycles: 0, deaths: 0 };
    food.harvest = harvest;
    const announceWeather = food.weatherYear !== year;
    if (announceWeather) {
      // Only years that differ from normal are announced, once per nation-year.
      food.weatherYear = year;
      if (weather !== "normal") recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: weather === "drought" ? `Drought in ${nation.id}: harvests fall to ${Math.round(HARVEST_WEATHER_FACTORS.drought * 100)}% this year.`
          : `Bumper harvest in ${nation.id}: crops reach ${Math.round(HARVEST_WEATHER_FACTORS.bumper * 100)}% this year.` });
    }
    if (announceWeather && hasEpidemic(world, nation.id, year)) {
      applyFamineDeaths(world, ids, EPIDEMIC_MORTALITY);
      recordEpidemic(world, nation.id);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Epidemic in ${nation.id}: a plague takes ${Math.round(EPIDEMIC_MORTALITY * 100)}% of the population.` });
      abandonCity(world, nation, ids);
    }
    if (announceWeather && hasGoldRush(world, nation.id, year)) {
      if (nation.treasury) nation.treasury.balance += GOLD_RUSH_CASH;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Gold rush in ${nation.id}: prospectors strike it rich, adding ${GOLD_RUSH_CASH} cash to the treasury.` });
      foundBoomtown(world, nation, ids, "gold-rush");
    }
    if (announceWeather && hasGoldenAge(world, nation.id, year)) {
      if (nation.treasury) nation.treasury.balance += GOLDEN_AGE_CASH;
      const unrest = world.domesticUnrest?.byNationId.get(nation.id);
      if (unrest) unrest.pressure = Math.max(0, unrest.pressure - GOLDEN_AGE_UNREST_RELIEF);
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Golden age in ${nation.id}: art and learning flourish, unrest eases and ${GOLDEN_AGE_CASH} cash is added to the treasury.` });
      foundBoomtown(world, nation, ids, "golden-age");
    }
    if (announceWeather && hasEruption(world, nation.id, year)) {
      applyFamineDeaths(world, ids, ERUPTION_MORTALITY);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Volcanic eruption in ${nation.id}: ${Math.round(ERUPTION_MORTALITY * 100)}% of the population dies and ash clouds dim next year's harvests.` });
      sendDisasterRelief(world, nation.id);
    }
    if (announceWeather && hasLocustSwarm(world, nation.id, year)) {
      food.stock *= 1 - LOCUST_STOCK_LOSS;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Locust swarm in ${nation.id}: ${Math.round(LOCUST_STOCK_LOSS * 100)}% of the grain reserve is devoured.` });
    }
    if (announceWeather && hasEarthquake(world, nation.id, year)) {
      applyFamineDeaths(world, ids, EARTHQUAKE_MORTALITY);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      if (nation.treasury) nation.treasury.balance = Math.max(0, nation.treasury.balance - EARTHQUAKE_REPAIR_COST);
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Earthquake in ${nation.id}: ${Math.round(EARTHQUAKE_MORTALITY * 100)}% of the population dies and repairs cost ${EARTHQUAKE_REPAIR_COST} cash.` });
      sendDisasterRelief(world, nation.id);
    }
    food.levy = levies.get(nation.id) ?? 0;
    food.demand = demand;
    if (world.time.slowTick === 0 || demand <= 0) continue;
    const available = food.stock + harvest + food.levy;
    const ration = RATION_POLICIES[food.rationPolicy ?? "normal"];
    const consumed = Math.min(available, demand * ration);
    food.rationCoverage = consumed / demand;
    const remaining = available - consumed;
    food.stock = Math.min(foodStorageLimit(demand, food.storageLevel), remaining);
    if (world.instrumentation) {
      world.instrumentation.incrementCounter("economy.foodHarvest", harvest);
      world.instrumentation.incrementCounter("economy.foodConsumption", consumed);
      world.instrumentation.incrementCounter("economy.foodStorageOverflow", remaining - food.stock);
    }
    const wasFamine = food.shortageCycles >= FAMINE_THRESHOLD;
    const famineCoverage = Math.min(0.9, ration - 0.01);
    food.shortageCycles = food.rationCoverage < famineCoverage ? food.shortageCycles + 1 : Math.max(0, food.shortageCycles - 2);
    const famine = food.shortageCycles >= FAMINE_THRESHOLD;
    updateReserveWarning(world, nation.id, food);
    if (famine && food.rationCoverage < famineCoverage) {
      const severity = (famineCoverage - food.rationCoverage) / famineCoverage;
      food.deaths += applyFamineDeaths(world, ids, severity * 0.035);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
    }
    if (famine && !wasFamine) recordEventMark(world, { kind: "famine", fromId: nation.capitalMesoId });
    if (famine !== wasFamine) recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: famine ? `Famine in ${nation.id}: only ${Math.round(food.rationCoverage * 100)}% of rations were supplied.`
        : `Food deliveries have eased the famine in ${nation.id}.` });
  }
}

export function isFamineRevolution(world: WorldState, food?: NationalFoodSupply): boolean {
  return world.settings?.foodEnabled !== false && !!food && food.shortageCycles >= 8 && food.rationCoverage < 0.7;
}

export function splitFoodSupply(parent: NationalFoodSupply | undefined, share: number): NationalFoodSupply | undefined {
  if (!parent) return undefined;
  const stock = parent.stock * Math.max(0, Math.min(1, share));
  parent.stock -= stock;
  return { ...parent, stock, harvest: parent.harvest * share, demand: parent.demand * share, levy: 0, deaths: 0, refugeesReceived: 0, storageLevel: 0, reserveWarning: false };
}
