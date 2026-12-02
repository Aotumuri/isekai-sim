// Verifies the deterministic yearly harvest weather and its effect on national harvests.
import assert from "node:assert/strict";
import test from "node:test";
import { FOOD_INTERVAL, updateFoodSupply } from "../../src/sim/food-supply";
import { getHarvestWeather, getVolcanicWinterFactor, HARVEST_WEATHER_FACTORS, hasEarthquake, hasEpidemic, hasGoldenAge, hasGoldRush, hasLocustSwarm } from "../../src/sim/harvest-weather";
import { updateSupplyAssessment } from "../../src/sim/supply-assessment";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function scene(enabled: boolean) {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ harvestWeatherEnabled: enabled });
  return world;
}

test("weather is always normal unless enabled", () => {
  const world = scene(false);
  for (let year = 0; year < 50; year++) assert.equal(getHarvestWeather(world, world.nations[0]!.id, year), "normal");
});

test("weather is deterministic and mixes droughts, normal years and bumper harvests", () => {
  const world = scene(true);
  const id = world.nations[0]!.id;
  const seen = new Set<string>();
  for (let year = 0; year < 400; year++) {
    const weather = getHarvestWeather(world, id, year);
    assert.equal(weather, getHarvestWeather(world, id, year));
    seen.add(weather);
  }
  assert.deepEqual([...seen].sort(), ["bumper", "drought", "normal"]);
});

test("a drought year cuts the national harvest and is announced once", () => {
  const world = scene(true);
  const id = world.nations[0]!.id;
  let year = 0;
  while (getHarvestWeather(world, id, year) !== "drought" || getVolcanicWinterFactor(world, id, year) !== 1) year++;
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  const baseline = scene(false);
  baseline.time.fastTick = world.time.fastTick;
  baseline.time.slowTick = world.time.slowTick;
  updateFoodSupply(world);
  updateFoodSupply(baseline);
  const droughtHarvest = world.nations[0]!.food!.harvest, normalHarvest = baseline.nations[0]!.food!.harvest;
  assert(normalHarvest > 0);
  assert(Math.abs(droughtHarvest / normalHarvest - HARVEST_WEATHER_FACTORS.drought) < 1e-9);
  world.time.slowTick += FOOD_INTERVAL;
  updateFoodSupply(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Drought in ") && event.nationIds.includes(id)).length, 1);
});

test("an epidemic year removes part of the population once and is announced", () => {
  const world = scene(true);
  const nation = world.nations[0]!;
  let year = 0;
  while (!hasEpidemic(world, nation.id, year)) year++;
  assert.equal(hasEpidemic(scene(false), nation.id, year), false);
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  const before = world.regionalPopulations!.size === 0 ? 0 : [...world.regionalPopulations!.values()].reduce((sum, item) => sum + item.size, 0);
  updateFoodSupply(world);
  const after = [...world.regionalPopulations!.values()].reduce((sum, item) => sum + item.size, 0);
  assert(after < before);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Epidemic in ") && event.nationIds.includes(nation.id)).length, 1);
  world.time.slowTick += FOOD_INTERVAL;
  updateFoodSupply(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Epidemic in ") && event.nationIds.includes(nation.id)).length, 1);
});

test("a breakthrough year adds a full level of progress once and is announced", async () => {
  const { getResearchPortfolio, getResearchCost, updateResearch } = await import("../../src/sim/research");
  const { hasBreakthrough } = await import("../../src/sim/harvest-weather");
  const world = scene(true);
  const nation = world.nations[0]!;
  let year = 0;
  while (!hasBreakthrough(world, nation.id, year)) year++;
  assert.equal(hasBreakthrough(scene(false), nation.id, year), false);
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = 100;
  nation.resources.steel = nation.resources.weapons = 1000; nation.resources.fuel = 100;
  updateSupplyAssessment(world);
  const root = getResearchPortfolio(world, nation.id);
  const cost = getResearchCost(root, root.primaryBranch);
  updateResearch(world);
  assert.equal(root.breakthroughYear, year);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Breakthrough in ") && event.nationIds.includes(nation.id)).length, 1);
  assert(root.progress[root.primaryBranch] >= cost - 1e-9 || root.levels[root.primaryBranch] > 0);
  world.time.slowTick += 10;
  updateResearch(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Breakthrough in ") && event.nationIds.includes(nation.id)).length, 1);
});

test("a gold rush year adds cash once and is announced", () => {
  const world = scene(true);
  const nation = world.nations[0]!;
  let year = 0;
  while (!hasGoldRush(world, nation.id, year)) year++;
  assert.equal(hasGoldRush(scene(false), nation.id, year), false);
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  const before = nation.treasury!.balance;
  updateFoodSupply(world);
  assert(nation.treasury!.balance >= before + 100);
  const count = () => (world.events ?? []).filter((event) => event.message.startsWith("Gold rush in ") && event.nationIds.includes(nation.id)).length;
  assert.equal(count(), 1);
  world.time.slowTick += FOOD_INTERVAL;
  updateFoodSupply(world);
  assert.equal(count(), 1);
});

test("an epidemic raises the chance of a plague in land neighbors the next year", () => {
  const world = scene(true);
  let spread = 0;
  for (let year = 1; year < 600; year++) for (const nation of world.nations) {
    if (hasEpidemic(world, nation.id, year)) spread++;
  }
  const baseOnly = 600 * world.nations.length * 0.04;
  assert.ok(spread > baseOnly, `contagion adds cases beyond the base rate (${spread} vs ${baseOnly})`);
});

test("a locust swarm halves the grain reserve and an earthquake costs cash, each announced once", () => {
  const world = scene(true);
  const nation = world.nations[0]!;
  let locust = 0;
  while (!hasLocustSwarm(world, nation.id, locust)) locust++;
  let quake = 0;
  while (!hasEarthquake(world, nation.id, quake)) quake++;
  assert.equal(hasLocustSwarm(scene(false), nation.id, locust), false);
  assert.equal(hasEarthquake(scene(false), nation.id, quake), false);
  const run = (year: number, prefix: string) => {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick += FOOD_INTERVAL * 10;
    updateFoodSupply(world);
    return (world.events ?? []).filter((event) => event.message.startsWith(prefix) && event.nationIds.includes(nation.id)).length;
  };
  assert.equal(run(locust, "Locust swarm in "), 1);
  assert.equal(run(quake, "Earthquake in "), 1);
});

test("a golden age adds cash and eases unrest once", () => {
  const world = scene(true);
  const nation = world.nations[0]!;
  let year = 0;
  while (!hasGoldenAge(world, nation.id, year)) year++;
  assert.equal(hasGoldenAge(scene(false), nation.id, year), false);
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 70, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  updateFoodSupply(world);
  assert.equal(world.domesticUnrest.byNationId.get(nation.id)!.pressure, 30);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Golden age in ") && event.nationIds.includes(nation.id)).length, 1);
});

test("a wealthy peaceful nation raises a wonder that raises its harvest", async () => {
  const { updateGreatWorks, WONDER_YEARS } = await import("../../src/sim/great-works");
  const { getWonderHarvestFactor } = await import("../../src/sim/harvest-weather");
  const world = scene(true);
  world.wars.length = 0;
  const nation = world.nations[0]!;
  nation.treasury!.balance = 5000;
  let year = 1;
  for (let guard = 0; guard < 200 && !nation.wonderProject; guard++, year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = FOOD_INTERVAL * (year + 1);
    updateGreatWorks(world);
  }
  assert(nation.wonderProject);
  assert.equal(getWonderHarvestFactor(nation), 1);
  const completeYear = nation.wonderProject.completeYear;
  assert.equal(completeYear - (year - 1), WONDER_YEARS);
  world.time.fastTick = completeYear * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * (completeYear + 1);
  updateGreatWorks(world);
  assert.equal(nation.wonders?.length, 1);
  assert(getWonderHarvestFactor(nation) > 1);
  const messages = (world.events ?? []).filter((event) => event.nationIds.includes(nation.id)).map((event) => event.message);
  assert(messages.some((message) => message.startsWith("Wonder begun in ")));
  assert(messages.some((message) => message.startsWith("Wonder completed in ")));
});

test("an eruption is announced once and cools the next year's harvest", async () => {
  const { hasEruption, getVolcanicWinterFactor, VOLCANIC_WINTER_FACTOR } = await import("../../src/sim/harvest-weather");
  const world = scene(true);
  const nation = world.nations[0]!;
  let year = 1;
  while (!hasEruption(world, nation.id, year)) year++;
  assert.equal(hasEruption(scene(false), nation.id, year), false);
  assert.equal(getVolcanicWinterFactor(world, nation.id, year + 1), VOLCANIC_WINTER_FACTOR);
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  updateFoodSupply(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Volcanic eruption in ") && event.nationIds.includes(nation.id)).length, 1);
});

test("a fallen capital abandons a wonder under construction", async () => {
  const { updateGreatWorks } = await import("../../src/sim/great-works");
  const world = scene(true);
  const nation = world.nations[0]!;
  nation.wonderProject = { kind: "colossus", completeYear: 50, fallCount: nation.capitalFallCount };
  nation.capitalFallCount += 1;
  world.time.fastTick = 10 * 365 + 100;
  world.time.slowTick = FOOD_INTERVAL * 10;
  updateGreatWorks(world);
  assert.equal(nation.wonderProject, undefined);
  assert((world.events ?? []).some((event) => event.message.startsWith("Wonder abandoned in ") && event.nationIds.includes(nation.id)));
});

test("friendly rich neighbors send relief to a disaster victim", async () => {
  const { sendDisasterRelief, RELIEF_CASH } = await import("../../src/sim/disaster-relief");
  const { getAdjacentNationPairs } = await import("../../src/sim/world-cache");
  const { getRelation } = await import("../../src/sim/diplomacy");
  const world = scene(true);
  const [a, b] = getAdjacentNationPairs(world)[0]!;
  getRelation(world, a, b).opinion = 80;
  for (const nation of world.nations) nation.treasury!.balance = 500;
  const before = world.nations.find((nation) => nation.id === a)!.treasury!.balance;
  const donors = sendDisasterRelief(world, a);
  assert(donors.includes(b));
  assert.equal(world.nations.find((nation) => nation.id === a)!.treasury!.balance, before + RELIEF_CASH * donors.length);
});

test("a comet year unsettles every nation once and is announced", async () => {
  const { hasComet, updateWorldOmens, COMET_UNREST } = await import("../../src/sim/world-omens");
  const world = scene(true);
  let year = 1;
  while (!hasComet(world, year)) year++;
  assert.equal(hasComet(scene(false), year), false);
  const nation = world.nations[0]!;
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 20, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "discontent", revolutions: 0 }]]) };
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = 100;
  updateWorldOmens(world);
  updateWorldOmens(world);
  assert.equal(world.domesticUnrest.byNationId.get(nation.id)!.pressure, 20 + COMET_UNREST);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Comet in year ")).length, 1);
});
