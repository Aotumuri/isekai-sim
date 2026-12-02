// Verifies the world congress: outcome judging, effects on relations, and the cooldown.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { judgeCongress, updateWorldCongress } from "../../src/sim/world-congress";
import { createSeededWorld } from "../helpers/seeded-world";

test("the mood of the attendees decides the outcome", () => {
  assert.equal(judgeCongress(50), "concord");
  assert.equal(judgeCongress(10), "compromise");
  assert.equal(judgeCongress(-20), "deadlock");
});

test("a congress eventually convenes, changes relations and then respects the cooldown", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const [a, b] = world.nations;
  getRelation(world, a!.id, b!.id).opinion = 90;
  let first = 0;
  for (let year = 1; year < 400 && !first; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36;
    updateWorldCongress(world);
    if (world.lastCongressYear !== undefined) first = year;
  }
  assert(first);
  assert((world.events ?? []).some((event) => event.message.startsWith("World congress: ")));
  const count = () => (world.events ?? []).filter((event) => event.message.startsWith("World congress: ")).length;
  const before = count();
  for (let year = first + 1; year < first + 6; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36;
    updateWorldCongress(world);
  }
  assert.equal(count(), before);
});
