// Verifies great fires: over many years some capital burns, costing people and treasury, and it never fires without turbulence.
import assert from "node:assert/strict";
import test from "node:test";
import { updateGreatFires } from "../../src/sim/great-fires";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createTreasury } from "../../src/sim/treasury";
import { createSeededWorld } from "../helpers/seeded-world";

test("fires strike capitals over the centuries and cost the treasury", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  for (const nation of world.nations) nation.treasury = createTreasury(1000);
  for (let year = 1; year <= 400; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 10;
    updateGreatFires(world);
  }
  const fires = (world.events ?? []).filter((event) => event.message.startsWith("Great fire in "));
  assert(fires.length > 0, "400 years should see a fire");
  assert(world.nations.some((nation) => nation.treasury!.balance < 1000));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "fire"), "a fire leaves a map mark");
});

test("no fires without political turbulence", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: false });
  for (let year = 1; year <= 200; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 10;
    updateGreatFires(world);
  }
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Great fire in ")).length, 0);
});
