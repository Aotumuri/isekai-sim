// Verifies that powers draw weak neighbours into tribute, collect it, and lose tributaries that outgrow them.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation, isDiplomaticallyProtected } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { areTributePartners, getTributes, updateTribute, TRIBUTE_REVIEW_OFFSET } from "../../src/sim/tribute";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = world.nations;
  getTributes(world).push({ overlordId: a!.id, tributaryId: b!.id, sinceSlowTick: 0 });
  return { world, a: a!, b: b! };
}

test("a tributary pays tribute, is protected from its overlord and warms toward it", () => {
  const { world, a, b } = scene();
  a.treasury!.balance = 0; b.treasury!.balance = 240;
  getRelation(world, a.id, b.id).opinion = 0;
  // The tributary has no army, so the tribute stands.
  world.units = world.units.filter((unit) => unit.nationId !== b.id);
  world.time.slowTick = 36 + TRIBUTE_REVIEW_OFFSET;
  updateTribute(world);
  assert(areTributePartners(world, a.id, b.id));
  assert(a.treasury!.balance > 0);
  assert(b.treasury!.balance < 240);
  assert(isDiplomaticallyProtected(world, a.id, b.id));
  assert(getRelation(world, a.id, b.id).opinion > 0);
});

test("a hostile tributary throws off tribute and the chronicle records it", () => {
  const { world, a, b } = scene();
  getRelation(world, a.id, b.id).opinion = -80;
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.slowTick = 36 + TRIBUTE_REVIEW_OFFSET;
  updateTribute(world);
  assert.equal(areTributePartners(world, a.id, b.id), false);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "tribute-ended" && entry.names.length === 2));
});
