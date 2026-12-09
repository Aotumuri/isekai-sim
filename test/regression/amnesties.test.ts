// Verifies amnesties: a restless solvent nation eventually pardons its rebels, a calm or poor one never does.
import assert from "node:assert/strict";
import test from "node:test";
import { AMNESTY_COST, AMNESTY_MIN_BALANCE, AMNESTY_MIN_UNREST, updateAmnesties } from "../../src/sim/amnesties";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a restless solvent nation grants an amnesty, others do not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = world.nations;
  a!.treasury!.balance = AMNESTY_MIN_BALANCE + 1000; b!.treasury!.balance = 10;
  getDomesticUnrest(world, b!.id).pressure = 90;
  getDomesticUnrest(world, a!.id).pressure = AMNESTY_MIN_UNREST - 20;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateAmnesties(world); }
  assert.equal(world.amnestyCount ?? 0, 0);
  getDomesticUnrest(world, a!.id).pressure = 90;
  const cash = a!.treasury!.balance;
  for (let year = 101; year <= 200 && !world.amnestyCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateAmnesties(world); }
  assert(world.amnestyCount! > 0);
  assert(a!.treasury!.balance <= cash - AMNESTY_COST);
  assert(getDomesticUnrest(world, a!.id).pressure < 90);
  assert((world.events ?? []).some((event) => event.message.startsWith("Amnesty: ")));
});
