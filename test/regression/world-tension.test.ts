// Verifies the world tension summary shown in the top bar.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { declareWar } from "../../src/sim/war-state";
import { getTensionBand, getWorldTension } from "../../src/sim/world-tension";

test("a world without wars is calm", () => {
  const world = createSocietyWorld();
  assert.deepEqual(getWorldTension(world), { score: 0, band: "calm" });
});

test("wars raise the score and a war involving every nation is a world war", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  const one = getWorldTension(world);
  assert.ok(one.score > 0);
  for (const nation of world.nations.slice(2)) declareWar(world.wars, a!.id, nation.id, world.time.fastTick);
  assert.equal(getWorldTension(world).band, "world-war");
});

test("band thresholds", () => {
  assert.equal(getTensionBand(9), "calm");
  assert.equal(getTensionBand(10), "uneasy");
  assert.equal(getTensionBand(30), "warring");
  assert.equal(getTensionBand(60), "world-war");
});
