// Verifies metropolises: a district that overtakes the reigning largest city is crowned, a marginal one is not.
import assert from "node:assert/strict";
import test from "node:test";
import { updateMetropolises } from "../../src/sim/metropolises";
import { getRegionalPopulations } from "../../src/sim/regional-population";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a district overtaking the largest city by the margin is crowned", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const populations = getRegionalPopulations(world), owners = getOwnerByMesoId(world), regions = getMesoById(world);
  const ids = [...populations.keys()].filter((id) => owners.has(id) && regions.get(id)?.type !== "sea").sort();
  for (const id of ids) populations.get(id)!.size = 1;
  populations.get(ids[0]!)!.size = 100;
  world.time.slowTick = 36; world.time.fastTick = 365;
  updateMetropolises(world);
  assert.equal(world.metropolisId, ids[0]);
  populations.get(ids[1]!)!.size = 105;
  world.time.slowTick = 72; world.time.fastTick = 730;
  updateMetropolises(world);
  assert.equal(world.metropolisId, ids[0]);
  populations.get(ids[1]!)!.size = 130;
  world.time.slowTick = 108; world.time.fastTick = 1095;
  updateMetropolises(world);
  assert.equal(world.metropolisId, ids[1]);
  assert((world.events ?? []).some((event) => event.message.startsWith("Metropolis: ")));
});
