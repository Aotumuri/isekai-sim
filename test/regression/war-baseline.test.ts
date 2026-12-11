// Verifies that surrender only counts the losses of the current war.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { declareWar } from "../../src/sim/war-state";
import { updateSurrender } from "../../src/sim/surrender";

test("capital falls from earlier wars do not make a nation surrender in a new one", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  a!.capitalFallCount = 5;
  a!.initialCityCount = 99;
  declareWar(world.wars, b!.id, a!.id, world.time.fastTick);
  updateSurrender(world);
  assert.equal(world.wars.length, 1, "the new war goes on");
  assert.ok(a!.surrenderScore < 0.2, `score ${a!.surrenderScore}`);
  assert.equal(a!.warBaseline?.capitalFalls, 5);
  a!.capitalFallCount = 8;
  updateSurrender(world);
  assert.ok(a!.surrenderScore >= 0.5, `capital falls in this war still count: score ${a!.surrenderScore}`);
});

test("the war baseline is cleared in peace", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  updateSurrender(world);
  assert.ok(a!.warBaseline);
  world.wars = [];
  updateSurrender(world);
  assert.equal(a!.warBaseline, undefined);
});
