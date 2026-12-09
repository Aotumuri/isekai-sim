// Verifies bread riots after hungry years and camp fever for nations at war on several fronts.
import assert from "node:assert/strict";
import test from "node:test";
import { RIOT_COVERAGE, RIOT_HUNGRY_YEARS, updateBreadRiots } from "../../src/sim/bread-riots";
import { updateWarTyphus } from "../../src/sim/contagion";
import { updateFoodSupply } from "../../src/sim/food-supply";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  updateFoodSupply(world);
  return world;
}

test("two hungry years in a row start bread riots, then a cooldown applies", () => {
  const world = scene();
  const nation = world.nations[0]!;
  for (let year = 1; year <= RIOT_HUNGRY_YEARS + 2; year++) {
    nation.food!.rationCoverage = RIOT_COVERAGE - 0.2;
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 10;
    updateBreadRiots(world);
  }
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Bread riots in ")).length, 1);
});

test("a nation fighting on several fronts eventually catches camp fever", () => {
  const world = scene();
  const [a, b, c] = world.nations;
  declareWar(world.wars, a!.id, b!.id, 0);
  declareWar(world.wars, a!.id, c!.id, 0);
  for (let year = 1; year <= 300 && !(world.events ?? []).some((event) => event.message.startsWith("Camp fever in ")); year++) {
    world.time.slowTick = year * 36 + 10;
    updateWarTyphus(world);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Camp fever in ")));
});
