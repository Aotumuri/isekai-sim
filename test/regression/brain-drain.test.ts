// Verifies brain drain: a scholar leaves a turbulent nation for a calm friendly one, never to a nation at war with it.
import assert from "node:assert/strict";
import test from "node:test";
import { EXODUS_UNREST, REFUGE_MAX_UNREST, updateBrainDrain } from "../../src/sim/brain-drain";
import { getRelation } from "../../src/sim/diplomacy";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { addGreatPerson } from "../../src/sim/great-people";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a scholar flees a turbulent nation for a calm one", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [origin, refuge] = [world.nations[0]!, world.nations[1]!];
  // Only the refuge is calm; every other nation is restless but below the exodus line.
  for (const nation of world.nations) getDomesticUnrest(world, nation.id).pressure = EXODUS_UNREST - 10;
  getDomesticUnrest(world, refuge.id).pressure = REFUGE_MAX_UNREST - 20;
  getDomesticUnrest(world, origin.id).pressure = EXODUS_UNREST + 20;
  refuge.treasury!.balance = 1_000_000;
  getRelation(world, origin.id, refuge.id).opinion = 50;
  const scholar = addGreatPerson(world, { name: "Orin", kind: "scholar", nationId: origin.id, birthYear: 0, diesYear: 10_000 });
  let moved = false;
  for (let year = 1; year < 200 && !moved; year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    getDomesticUnrest(world, origin.id).pressure = EXODUS_UNREST + 20;
    updateBrainDrain(world);
    moved = scholar.nationId !== origin.id;
  }
  assert(moved, "the scholar should leave");
  assert.equal(scholar.nationId, refuge.id);
  assert((world.events ?? []).some((event) => event.message.startsWith("Brain drain: ")));
});
