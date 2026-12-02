// Verifies the ongoing-war summary used by the war panel.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { declareWar } from "../../src/sim/war-state";
import { getWarList } from "../../src/sim/war-list";

test("war list reports ongoing wars with their duration", () => {
  const world = createSocietyWorld();
  assert.equal(getWarList(world, 5).length, 0);
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  world.time.fastTick += 30;
  const list = getWarList(world, 5);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.durationDays, 30);
  assert.equal(list[0]!.aggressorHoldings, 0);
  assert.equal(list[0]!.cause, undefined);
  world.wars[0]!.cause = "revanche";
  assert.equal(getWarList(world, 5)[0]!.cause, "revanche");
  assert.equal(getWarList(world, 0).length, 0);
});
