// Verifies that conquerors raze some taken cities, never capitals, and leave a fire mark.
import assert from "node:assert/strict";
import test from "node:test";
import { razeConqueredCities, RAZE_PERCENT } from "../../src/sim/razed-cities";
import { getMesoById } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("some conquered cities are razed over time, and the capital never is", () => {
  const world = createSeededWorld({ quick: true });
  const regions = getMesoById(world);
  const cities = world.mesoRegions.filter((region) => region.building === "city").map((region) => region.id);
  assert(RAZE_PERCENT > 0 && cities.length > 0);
  const version = world.buildingVersion;
  let razed: string[] = [];
  for (let tick = 0; tick < 200 && !razed.length; tick++) { world.time.slowTick = tick; razed = razeConqueredCities(world, world.nations[0]!.id, cities); }
  assert(razed.length > 0, "a city should burn eventually");
  assert.equal(regions.get(razed[0] as never)!.building, null);
  assert(world.buildingVersion > version);
  assert((world.events ?? []).some((event) => event.message.startsWith("Razed city: ")));
  assert.equal(razeConqueredCities(world, world.nations[0]!.id, world.nations.map((nation) => nation.capitalMesoId)).length, 0);
});
