// Verifies victory parades: a victor of a large settlement parades and calms its people, a small one does not.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { holdVictoryParade, PARADE_MIN_DISTRICTS, PARADE_UNREST_RELIEF } from "../../src/sim/victory-parades";
import { createSeededWorld } from "../helpers/seeded-world";

test("a large settlement brings a parade, a small one does not", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = world.nations;
  getDomesticUnrest(world, a!.id).pressure = 40;
  assert.equal(holdVictoryParade(world, a!.id, b!.id, PARADE_MIN_DISTRICTS - 1), false);
  assert.equal(getDomesticUnrest(world, a!.id).pressure, 40);
  assert.equal(holdVictoryParade(world, a!.id, b!.id, PARADE_MIN_DISTRICTS), true);
  assert.equal(getDomesticUnrest(world, a!.id).pressure, 40 - PARADE_UNREST_RELIEF);
  assert((world.events ?? []).some((event) => event.message.startsWith("Victory parade: ")));
});
