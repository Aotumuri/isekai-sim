// Verifies contagion: a fresh epidemic may spill into neighbours once, and spread epidemics do not spread again.
import assert from "node:assert/strict";
import test from "node:test";
import { updateContagion } from "../../src/sim/contagion";
import { recordEpidemic } from "../../src/sim/outbreaks";
import { updateFoodSupply } from "../../src/sim/food-supply";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("an epidemic can spill into a neighbour exactly once and the spill does not chain", () => {
  let spilled = 0;
  for (let seed = 1; seed <= 12 && spilled === 0; seed++) {
    const world = createSeededWorld({ quick: true });
    world.worldSeed = seed;
    updateFoodSupply(world);
    const [source] = getAdjacentNationPairs(world)[0]!;
    recordEpidemic(world, source);
    world.time.fastTick += 1;
    updateContagion(world);
    const spread = world.events!.filter((event) => event.message.startsWith("Plague spreads:")).length;
    updateContagion(world);
    assert.equal(world.events!.filter((event) => event.message.startsWith("Plague spreads:")).length, spread, "a handled epidemic does not spread twice");
    if (spread > 0) assert((world.eventMarks ?? []).some((mark) => mark.kind === "plague"), "the spill leaves a map arrow");
    spilled += spread;
  }
  assert(spilled > 0, "some seed should let the plague cross a border");
});
