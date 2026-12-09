// Verifies harvest festivals: bumper harvests eventually bring a feast that eases unrest.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { updateHarvestFestivals } from "../../src/sim/harvest-festivals";
import { getHarvestWeather, getWeatherYear } from "../../src/sim/harvest-weather";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a bumper harvest can bring a festival that eases unrest", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true, harvestWeatherEnabled: true });
  for (const nation of world.nations) getDomesticUnrest(world, nation.id).pressure = 50;
  for (let year = 1; year <= 100 && !world.festivalCount; year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    if (!world.nations.some((nation) => getHarvestWeather(world, nation.id, getWeatherYear(world)) === "bumper")) continue;
    updateHarvestFestivals(world);
  }
  assert((world.festivalCount ?? 0) > 0, "a festival should be held");
  assert(world.nations.some((nation) => getDomesticUnrest(world, nation.id).pressure < 50));
  assert((world.events ?? []).some((event) => event.message.startsWith("Harvest festival: ")));
});
