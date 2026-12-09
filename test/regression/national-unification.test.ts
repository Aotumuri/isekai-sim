// Verifies that cooperative neighbours of one ancestry that like each other unite into a single state.
import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { getRelation } from "../../src/sim/diplomacy";
import { createDoctrineCharacter } from "../../src/sim/nation-character";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { getDominantAncestry, UNIFICATION_REVIEW_OFFSET, updateNationalUnification } from "../../src/sim/national-unification";
import { getRegionalPopulations } from "../../src/sim/regional-population";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  getRegionalPopulations(world);
  const [aId, bId] = getAdjacentNationPairs(world)[0]!;
  const a = world.nations.find((nation) => nation.id === aId)!, b = world.nations.find((nation) => nation.id === bId)!;
  a.character = createDoctrineCharacter("merchant"); b.character = createDoctrineCharacter("merchant");
  // Give both nations the same single ancestry.
  for (const population of world.regionalPopulations!.values()) { population.ancestry = population.ancestry.map((_, index) => (index === 0 ? population.size : 0)); }
  const relation = getRelation(world, aId, bId);
  relation.opinion = 90; relation.trust = 90;
  return { world, a, b };
}

function review(world: ReturnType<typeof scene>["world"], year: number) {
  world.time.slowTick = year * 36 + UNIFICATION_REVIEW_OFFSET;
  updateNationalUnification(world);
}

test("cooperative neighbours of one ancestry eventually unite", () => {
  const { world, a, b } = scene();
  assert.equal(getDominantAncestry(world, a.id)?.group, 0);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 21; year < 400 && a.macroRegionIds.length && b.macroRegionIds.length; year++) review(world, year);
  assert(a.macroRegionIds.length === 0 || b.macroRegionIds.length === 0);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "national-unification" && entry.names.length === 2));
});

test("nations at odds do not unite", () => {
  const { world, a, b } = scene();
  getRelation(world, a.id, b.id).opinion = 10;
  for (let year = 21; year < 200; year++) review(world, year);
  assert(a.macroRegionIds.length > 0 && b.macroRegionIds.length > 0);
});
