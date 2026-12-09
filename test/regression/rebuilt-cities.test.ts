// Verifies rebuilt cities: a razed city is rebuilt only after the delay, by a solvent peaceful owner.
import assert from "node:assert/strict";
import test from "node:test";
import { recordRazedCity, REBUILD_DELAY_YEARS, updateRebuiltCities } from "../../src/sim/rebuilt-cities";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a razed city is rebuilt after the delay", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const districtId = [...getOwnerByMesoId(world).keys()].find((id) => getMesoById(world).get(id)?.type !== "sea")!;
  const region = getMesoById(world).get(districtId)!;
  region.building = null;
  const owner = world.nations.find((nation) => nation.id === getOwnerByMesoId(world).get(districtId))!;
  owner.treasury!.balance = 5000;
  world.time.slowTick = 36; world.time.fastTick = 365;
  recordRazedCity(world, districtId);
  for (let year = 2; year < 1 + REBUILD_DELAY_YEARS; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRebuiltCities(world); }
  assert.equal(region.building, null);
  for (let year = 1 + REBUILD_DELAY_YEARS; year <= 60 && region.building === null; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRebuiltCities(world); }
  assert.equal(region.building, "city");
  assert((world.events ?? []).some((event) => event.message.startsWith("Rebuilt city: ")));
});
