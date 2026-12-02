import assert from "node:assert/strict";
import test from "node:test";
import { getLandRanking } from "../../src/sim/land-ranking";
import { createSocietyWorld } from "../helpers/society-world";

test("land ranking sorts active nations and shares sum to one", () => {
  const world = createSocietyWorld();
  const ranking = getLandRanking(world, 10);
  assert.equal(ranking.length, world.nations.length);
  for (let i = 1; i < ranking.length; i++) assert(ranking[i - 1]!.regionCount >= ranking[i]!.regionCount);
  assert(Math.abs(ranking.reduce((sum, entry) => sum + entry.share, 0) - 1) < 1e-9);
});

test("land ranking omits nations without territory and honors the limit", () => {
  const world = createSocietyWorld();
  world.nations[0]!.macroRegionIds = [];
  assert.equal(getLandRanking(world, 10).length, world.nations.length - 1);
  assert.equal(getLandRanking(world, 1).length, 1);
});
