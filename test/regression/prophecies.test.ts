// Verifies prophecies: seers speak occasionally, and each one is judged by the nation's land years later.
import assert from "node:assert/strict";
import test from "node:test";
import { PROPHECY_YEARS, updateProphecies } from "../../src/sim/prophecies";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function advanceYears(world: ReturnType<typeof createSeededWorld>, years: number, onYear?: () => void): void {
  for (let i = 0; i < years; i++) {
    world.time.fastTick += 365;
    world.time.slowTick += 36;
    updateProphecies(world);
    onYear?.();
  }
}

test("a spoken prophecy is judged after its term and recorded either way", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 1;
  advanceYears(world, 300);
  const spoken = world.events!.filter((event) => event.message.startsWith("Prophecy in "));
  const judged = world.events!.filter((event) => /^Prophecy (fulfilled|broken) in /.test(event.message));
  assert(spoken.length > 0, "seers should speak within 300 years");
  assert(judged.length > 0 && judged.length <= spoken.length);
  assert((world.prophecies?.list.length ?? 0) <= 3);
  assert(PROPHECY_YEARS > 0);
});

test("prophecies stay silent when political turbulence is off", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: false });
  world.time.slowTick = 1;
  advanceYears(world, 100);
  assert.equal(world.events?.some((event) => event.message.startsWith("Prophecy")) ?? false, false);
});
