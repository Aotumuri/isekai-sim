// Verifies border forts: a rich peaceful nation raises a fort facing a tense neighbour, which cools tension.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { FORT_MIN_BALANCE, updateBorderForts } from "../../src/sim/border-forts";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a tense frontier gets a fort that cools tension", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [aId, bId] = getAdjacentNationPairs(world)[0]!;
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = FORT_MIN_BALANCE + 1000;
  getRelation(world, aId, bId).tension = 10;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateBorderForts(world); }
  assert.equal(world.borderForts?.length ?? 0, 0, "no fort on a calm border");
  const relation = getRelation(world, aId, bId);
  for (let year = 101; year <= 500 && !world.borderForts?.length; year++) { relation.tension = 70; world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateBorderForts(world); }
  assert((world.borderForts?.length ?? 0) > 0, "a fort should be built");
  assert((world.events ?? []).some((event) => event.message.startsWith("Border fort: ")));
  relation.tension = 70;
  world.time.slowTick = 600 * 36; world.time.fastTick = 600 * 365;
  updateBorderForts(world);
  assert(relation.tension < 70);
});
