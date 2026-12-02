// Verifies that a disputed succession can split a large monarchy, and that smaller states are untouched.
import assert from "node:assert/strict";
import test from "node:test";
import { getGovernmentForm } from "../../src/sim/government-forms";
import { fragmentEmpire } from "../../src/sim/imperial-fragmentation";
import { getRelation } from "../../src/sim/diplomacy";
import { getNationalPolitics } from "../../src/sim/politics";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const empire = world.nations[0]!;
  getNationalPolitics(world, empire).system = "monarchy";
  const capitals = new Set(world.nations.map((nation) => nation.capitalMesoId));
  for (const macro of world.macroRegions) {
    if (macro.nationId === empire.id || macro.mesoRegionIds.some((id) => capitals.has(id))) continue;
    if (empire.macroRegionIds.length / world.macroRegions.length >= 0.3) break;
    macro.nationId = empire.id;
    empire.macroRegionIds.push(macro.id);
  }
  for (const nation of world.nations) nation.macroRegionIds = world.macroRegions.filter((macro) => macro.nationId === nation.id).map((macro) => macro.id);
  world.territoryVersion++;
  world.mapVersion++;
  return { world, empire };
}

test("a disputed succession in an empire tears its farthest province away", () => {
  const { world, empire } = scene();
  assert.equal(getGovernmentForm(world, empire), "empire");
  const before = world.nations.length;
  const rival = world.nations.find((nation) => nation.id !== empire.id && nation.macroRegionIds.length)!;
  getRelation(world, rival.id, empire.id).opinion = -100;
  let fragmented = false;
  for (let year = 1; year < 200 && !fragmented; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36;
    fragmented = fragmentEmpire(world, empire);
  }
  assert(fragmented);
  assert.equal(world.nations.length, before + 1);
  assert((world.events ?? []).some((event) => event.message.startsWith("Empire fragments in ")));
  assert(world.wars.some((war) => war.cause === "succession"));
  const founded = world.nations[world.nations.length - 1]!;
  assert((world.events ?? []).some((event) => event.message.startsWith("Recognition: ")));
});

test("a small nation never fragments", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const nation = [...world.nations].sort((a, b) => a.macroRegionIds.length - b.macroRegionIds.length)[0]!;
  for (let year = 1; year < 100; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36;
    assert.equal(fragmentEmpire(world, nation), false);
  }
});
