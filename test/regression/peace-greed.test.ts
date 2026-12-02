import assert from "node:assert/strict";
import test from "node:test";
import { createFixedSocietyWorld } from "../helpers/fixed-society-world";
import { getPeaceGreed } from "../../src/sim/war-campaign/peace-recognition";

test("peace greed stays within bounds and falls as war weariness grows", () => {
  const world = createFixedSocietyWorld();
  const [a, b] = world.nations;
  assert.ok(a && b);
  a.warCooperation = 1;
  const eager = getPeaceGreed(world, a.id, b.id);
  a.warCooperation = 0;
  const weary = getPeaceGreed(world, a.id, b.id);
  assert.ok(eager >= 0 && eager <= 1 && weary >= 0 && weary <= 1);
  assert.ok(weary <= eager);
  assert.equal(getPeaceGreed(world, a.id, b.id), weary, "deterministic for the same war");
});
