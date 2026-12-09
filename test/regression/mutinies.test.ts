// Verifies mutinies: a long war plus high unrest eventually costs a nation manpower and records a headline.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { MUTINY_MIN_UNREST, updateMutinies } from "../../src/sim/mutinies";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

test("a long war and high unrest make troops mutiny, but a young war does not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = [world.nations[0]!, world.nations[1]!];
  declareWar(world.wars, a.id, b.id, 0);
  const unit = world.units.find((item) => item.nationId === a.id && item.domain === "land")!;
  const manpower = unit.manpower;
  getDomesticUnrest(world, a.id).pressure = MUTINY_MIN_UNREST + 20;
  world.time.slowTick = 36; world.time.fastTick = 100;
  updateMutinies(world);
  assert.equal(unit.manpower, manpower, "a war younger than two years breeds no mutiny");
  let mutinied = false;
  for (let year = 3; year < 200 && !mutinied; year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    getDomesticUnrest(world, a.id).pressure = MUTINY_MIN_UNREST + 20;
    updateMutinies(world);
    mutinied = (world.events ?? []).some((event) => event.message.startsWith("Mutiny in "));
  }
  assert(mutinied, "a mutiny should happen eventually");
  assert(unit.manpower < manpower);
});
