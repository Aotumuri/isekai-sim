// Verifies solar eclipses: they happen in some years, cool tense relations, and never without natural events.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { ECLIPSE_TENSION_RELIEF, hasSolarEclipse, updateSolarEclipses } from "../../src/sim/solar-eclipses";
import { createSeededWorld } from "../helpers/seeded-world";

test("an eclipse year cools tense relations", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true, harvestWeatherEnabled: true });
  const [a, b] = world.nations;
  const relation = getRelation(world, a!.id, b!.id);
  let year = 1;
  while (!hasSolarEclipse(world, year) && year < 2000) year++;
  assert(year < 2000, "an eclipse year should exist");
  relation.tension = 60;
  world.time.slowTick = year * 36; world.time.fastTick = year * 365;
  updateSolarEclipses(world);
  assert.equal(relation.tension, 60 - ECLIPSE_TENSION_RELIEF);
  assert((world.events ?? []).some((event) => event.message.startsWith("Eclipse in year ")));
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  assert.equal(hasSolarEclipse(world, year), false);
});
