// Verifies royal roads: a rich peaceful nation builds roads that earn income, and a lost end removes the road.
import assert from "node:assert/strict";
import test from "node:test";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { ROAD_MIN_BALANCE, updateRoyalRoads } from "../../src/sim/royal-roads";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich nation builds roads and a lost end removes them", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = 0;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRoyalRoads(world); }
  assert.equal(world.royalRoads?.length ?? 0, 0);
  for (let year = 101; year <= 600 && !world.royalRoads?.length; year++) {
    for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = ROAD_MIN_BALANCE + 500;
    world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRoyalRoads(world);
  }
  assert((world.royalRoads?.length ?? 0) > 0, "a road should be built");
  assert((world.events ?? []).some((event) => event.message.startsWith("Royal road: ")));
  const road = world.royalRoads![0]!;
  world.occupation.mesoById.set(road.toId, world.nations.find((nation) => nation.id !== road.nationId)!.id);
  world.time.slowTick = 700 * 36; world.time.fastTick = 700 * 365;
  updateRoyalRoads(world);
  assert(!world.royalRoads!.includes(road));
});
