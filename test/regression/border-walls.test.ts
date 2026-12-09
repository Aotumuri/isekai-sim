// Verifies border walls: a rich rival raises one, tension falls, and the wall disappears with the rivalry.
import assert from "node:assert/strict";
import test from "node:test";
import { updateBorderWalls, WALL_COST } from "../../src/sim/border-walls";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("the richer rival builds a wall that cools tension and falls with the rivalry", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [a, b] = world.nations;
  a!.treasury!.balance = 2000; b!.treasury!.balance = 100;
  world.rivalries = { list: [{ key: `${a!.id}|${b!.id}`, nationAId: a!.id, nationBId: b!.id, lastWarYear: 1 }], warYears: new Map(), seenWarIds: new Set(), lastYear: 1 };
  const relation = getRelation(world, a!.id, b!.id);
  relation.tension = 60;
  world.time.slowTick = 36; world.time.fastTick = 365;
  updateBorderWalls(world);
  assert.equal(world.borderWalls?.length, 1);
  assert.equal(world.borderWalls![0]!.builderId, a!.id);
  assert.equal(a!.treasury!.balance, 2000 - WALL_COST);
  assert(relation.tension < 60);
  world.rivalries.list = [];
  world.time.slowTick = 72; world.time.fastTick = 730;
  updateBorderWalls(world);
  assert.equal(world.borderWalls?.length, 0);
});
