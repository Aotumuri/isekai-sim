// Verifies tsunamis: earthquake years eventually flood a coastal district, thinning its people and leaving a mark.
import assert from "node:assert/strict";
import test from "node:test";
import { getWeatherYear, hasEarthquake } from "../../src/sim/harvest-weather";
import { getRegionalPopulations } from "../../src/sim/regional-population";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { updateTsunamis, TSUNAMI_MORTALITY } from "../../src/sim/tsunamis";
import { createSeededWorld } from "../helpers/seeded-world";

test("an earthquake year can flood a district and thin its people", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true, harvestWeatherEnabled: true });
  const before = new Map([...getRegionalPopulations(world)].map(([id, population]) => [id, population.size]));
  let burned = false;
  for (let year = 1; year < 300 && !burned; year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    if (!world.nations.some((nation) => hasEarthquake(world, nation.id, getWeatherYear(world)))) continue;
    updateTsunamis(world);
    burned = (world.events ?? []).some((event) => event.message.startsWith("Tsunami in "));
  }
  assert(burned, "a tsunami should happen in some earthquake");
  const thinned = [...getRegionalPopulations(world)].filter(([id, population]) => population.size < before.get(id)!);
  assert(thinned.length > 0);
  // A district may burn more than once over the years, but never loses more than the fire's share in one blaze.
  assert(thinned.every(([id, population]) => population.size <= before.get(id)! * (1 - TSUNAMI_MORTALITY) + 1e-9));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "famine"));
});
