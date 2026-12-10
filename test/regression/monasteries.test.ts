// Verifies monasteries: a restless rich nation founds one, which then lowers unrest every year.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { MONASTERY_MIN_BALANCE, updateMonasteries } from "../../src/sim/monasteries";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a restless nation founds a monastery that calms unrest", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const nation = world.nations[0]!;
  for (const item of world.nations) if (item.treasury) item.treasury.balance = MONASTERY_MIN_BALANCE + 1000;
  for (let year = 1; year <= 300 && !world.monasteries?.length; year++) {
    getDomesticUnrest(world, nation.id).pressure = 50;
    world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateMonasteries(world);
  }
  assert((world.monasteries?.length ?? 0) > 0, "a monastery should be founded");
  assert((world.events ?? []).some((event) => event.message.startsWith("Monastery: ")));
  const unrest = getDomesticUnrest(world, nation.id);
  unrest.pressure = 50;
  world.time.slowTick = 999 * 36; world.time.fastTick = 999 * 365;
  updateMonasteries(world);
  assert(unrest.pressure < 50);
});
