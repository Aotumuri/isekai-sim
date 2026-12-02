// Verifies the deterministic yearly harvest weather and its effect on national harvests.
import assert from "node:assert/strict";
import test from "node:test";
import { FOOD_INTERVAL, updateFoodSupply } from "../../src/sim/food-supply";
import { getHarvestWeather, HARVEST_WEATHER_FACTORS, hasEpidemic } from "../../src/sim/harvest-weather";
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
  while (getHarvestWeather(world, id, year) !== "drought") year++;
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
