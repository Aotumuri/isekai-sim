// Verifies war memorials: a long war's end raises one and eases unrest, a short war's end does not.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { MEMORIAL_MIN_YEARS, MEMORIAL_UNREST_RELIEF, raiseWarMemorial } from "../../src/sim/war-memorials";
import { createSeededWorld } from "../helpers/seeded-world";

test("only long wars earn a memorial", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = world.nations;
  getDomesticUnrest(world, a!.id).pressure = 30;
  world.time.fastTick = 365 * 10;
  assert.equal(raiseWarMemorial(world, a!.id, b!.id, 365 * 10 - 365 * (MEMORIAL_MIN_YEARS - 1)), false);
  assert.equal(getDomesticUnrest(world, a!.id).pressure, 30);
  assert.equal(raiseWarMemorial(world, a!.id, b!.id, 365 * 10 - 365 * MEMORIAL_MIN_YEARS), true);
  assert.equal(getDomesticUnrest(world, a!.id).pressure, 30 - MEMORIAL_UNREST_RELIEF);
  assert((world.events ?? []).some((event) => event.message.startsWith("War memorial: ")));
});
