// Verifies climate eras: deterministic, temperate in the grace years, shifting harvest odds, and announced once.
import assert from "node:assert/strict";
import test from "node:test";
import { CLIMATE_ERA_YEARS, CLIMATE_GRACE_YEARS, getClimateEra, updateClimate } from "../../src/sim/climate";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getHarvestWeather } from "../../src/sim/harvest-weather";
import { createSeededWorld } from "../helpers/seeded-world";

test("the grace years are temperate and later eras are deterministic and varied", () => {
  const world = createSeededWorld({ quick: true });
  for (let year = 0; year < CLIMATE_GRACE_YEARS; year++) assert.equal(getClimateEra(world, year), "temperate");
  const eras = new Set<string>();
  for (let era = 1; era < 60; era++) eras.add(getClimateEra(world, era * CLIMATE_ERA_YEARS));
  assert(eras.has("cold") && eras.has("warm") && eras.has("temperate"));
  assert.equal(getClimateEra(world, 100), getClimateEra(world, 100));
});

test("a cold era brings more droughts than a warm one", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ harvestWeatherEnabled: true });
  const cold = [...Array(400).keys()].filter((year) => getClimateEra(world, year) === "cold");
  const warm = [...Array(400).keys()].filter((year) => getClimateEra(world, year) === "warm");
  const id = world.nations[0]!.id;
  const droughts = (years: number[]) => years.filter((year) => getHarvestWeather(world, id, year) === "drought").length / years.length;
  assert(cold.length > 0 && warm.length > 0);
  assert(droughts(cold) > droughts(warm));
});

test("an era change is announced once", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  let startYear = CLIMATE_GRACE_YEARS;
  while (getClimateEra(world, startYear) === getClimateEra(world, startYear - 1)) startYear++;
  world.time.fastTick = startYear * 365; world.time.slowTick = 5;
  updateClimate(world);
  updateClimate(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Climate: ")).length, 1);
});
