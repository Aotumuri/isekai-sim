// Verifies sister cities: friendly neighbours twin cities over time, and war ends the bond.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { updateSisterCities } from "../../src/sim/sister-cities";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("friendly neighbours twin cities and war breaks the bond", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [aId, bId] = getAdjacentNationPairs(world)[0]!;
  getRelation(world, aId, bId).opinion = 10;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateSisterCities(world); }
  assert.equal(world.sisterCities?.length ?? 0, 0, "no twinning below the opinion threshold");
  const relation = getRelation(world, aId, bId);
  relation.opinion = 60;
  for (let year = 101; year <= 700 && !world.sisterCities?.length; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateSisterCities(world); }
  assert((world.sisterCities?.length ?? 0) > 0, "a twinning should be made");
  assert((world.events ?? []).some((event) => event.message.startsWith("Sister cities: ")));
  const twin = world.sisterCities![0]!;
  declareWar(world.wars, twin.nationAId, twin.nationBId, 0);
  world.time.slowTick = 800 * 36; world.time.fastTick = 800 * 365;
  updateSisterCities(world);
  assert(!world.sisterCities!.includes(twin));
});
