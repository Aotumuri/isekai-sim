// Verifies coalitions: fearful rivals of an overwhelming power draw closer and the coalition is announced once.
import assert from "node:assert/strict";
import test from "node:test";
import { SOLIDARITY_OPINION, updateCoalitions } from "../../src/sim/coalitions";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("rivals of an overwhelming power grow closer and the coalition is announced once", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const ranked = [...world.nations].sort((a, b) => b.macroRegionIds.length - a.macroRegionIds.length);
  const [giant, first, second] = ranked;
  giant!.macroRegionIds = [...giant!.macroRegionIds, ...giant!.macroRegionIds, ...giant!.macroRegionIds];
  for (const nation of [first!, second!]) getRelation(world, nation.id, giant!.id).opinion = -20;
  const before = getRelation(world, first!.id, second!.id).opinion;
  world.time.slowTick = 5 * 36 + 9;
  world.time.fastTick = 5 * 365 + 100;
  updateCoalitions(world);
  assert.equal(getRelation(world, first!.id, second!.id).opinion, Math.min(100, before + SOLIDARITY_OPINION));
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Coalition: ")).length, 1);
  world.time.slowTick = 6 * 36 + 9;
  world.time.fastTick = 6 * 365 + 100;
  updateCoalitions(world);
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Coalition: ")).length, 1);
});
