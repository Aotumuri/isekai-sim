// Verifies town charters: a rich peaceful nation eventually founds a town beside a city, a poor one never does.
import assert from "node:assert/strict";
import test from "node:test";
import { CHARTER_MIN_BALANCE, updateTownCharters } from "../../src/sim/town-charters";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich nation founds a town over time, a poor one does not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const citiesBefore = world.mesoRegions.filter((region) => region.building === "city").length;
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = 0;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateTownCharters(world); }
  assert.equal(world.mesoRegions.filter((region) => region.building === "city").length, citiesBefore);
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = CHARTER_MIN_BALANCE + 500;
  for (let year = 101; year <= 400; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateTownCharters(world); for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = CHARTER_MIN_BALANCE + 500; }
  assert(world.mesoRegions.filter((region) => region.building === "city").length > citiesBefore, "a town should be founded");
  assert((world.events ?? []).some((event) => event.message.startsWith("Town charter: ")));
});
