// Verifies city icon scaling: bigger cities draw larger, within the limits, and unknown districts stay at 1.
import assert from "node:assert/strict";
import test from "node:test";
import { CITY_SIZE_MAX, CITY_SIZE_MIN, createCitySizeFactor } from "../../src/render/city-size-factor";
import { getRegionalPopulations } from "../../src/sim/regional-population";
import { createSeededWorld } from "../helpers/seeded-world";

test("larger cities get larger icons within the limits", () => {
  const world = createSeededWorld({ quick: true });
  const populations = getRegionalPopulations(world);
  const cities = world.mesoRegions.filter((region) => region.building === "city" && (populations.get(region.id)?.size ?? 0) > 0);
  assert(cities.length >= 2);
  const factor = createCitySizeFactor(world);
  const sorted = [...cities].sort((a, b) => populations.get(a.id)!.size - populations.get(b.id)!.size);
  assert(factor(sorted.at(-1)!.id) >= factor(sorted[0]!.id));
  for (const city of cities) assert(factor(city.id) >= CITY_SIZE_MIN && factor(city.id) <= CITY_SIZE_MAX);
  assert.equal(factor("missing" as never), 1);
});
