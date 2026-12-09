// Verifies harbors: a rich peaceful nation eventually raises a port in an empty coastal district, never in a poor one.
import assert from "node:assert/strict";
import test from "node:test";
import { HARBOR_MIN_BALANCE, updateHarbors } from "../../src/sim/harbors";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich nation raises a harbor over time, a poor one does not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const regions = getMesoById(world);
  const portsBefore = world.mesoRegions.filter((region) => region.building === "port").length;
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = 0;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateHarbors(world); }
  assert.equal(world.mesoRegions.filter((region) => region.building === "port").length, portsBefore);
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = HARBOR_MIN_BALANCE + 100;
  for (let year = 101; year <= 400; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateHarbors(world); }
  assert(world.mesoRegions.filter((region) => region.building === "port").length > portsBefore, "a harbor should be founded");
  assert((world.events ?? []).some((event) => event.message.startsWith("Harbor founded: ")) || (world.harborCount ?? 0) > 0);
  assert(regions.size > 0);
});
