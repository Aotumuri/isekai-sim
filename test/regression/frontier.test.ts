// Verifies frontier generation: unclaimed lands appear only when colonization is enabled and never break ownership invariants.
import assert from "node:assert/strict";
import test from "node:test";
import { getFrontierLands } from "../../src/sim/frontier";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("worlds without colonization have no frontier", () => {
  const world = createSeededWorld({ quick: true });
  assert.equal(world.frontier, undefined);
});

test("colonization leaves named unclaimed lands that no nation owns", () => {
  const world = createSeededWorld({ quick: true, config: { systems: { colonizationEnabled: true, mobilizationEnabled: false, diplomacyEnabled: false, researchEnabled: false, armsAidEnabled: false, tradeEnabled: false } } });
  const lands = getFrontierLands(world);
  assert(lands.length >= 1);
  const owners = getOwnerByMesoId(world);
  const names = new Set<string>();
  for (const land of lands) {
    assert.match(land.name, /^[A-Za-z]+$/);
    assert(!names.has(land.name));
    names.add(land.name);
    for (const id of land.regionIds) assert.equal(owners.has(id), false);
  }
  for (const nation of world.nations) assert(nation.macroRegionIds.length > 0);
  for (const macro of world.macroRegions) assert(macro.mesoRegionIds.length > 0);
});
