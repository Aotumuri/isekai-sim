// Verifies governorates: founding over annexed districts, settling, revolt with concession or crackdown, and integration.
import assert from "node:assert/strict";
import test from "node:test";
import { getGovernorates, GOVERNORATE_MIN_DISTRICTS, updateGovernorates } from "../../src/sim/governorates";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";

function scene(resistance = 0.6, count = GOVERNORATE_MIN_DISTRICTS) {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const nation = world.nations[0]!;
  const ids = world.macroRegions.filter((macro) => macro.nationId === nation.id).flatMap((macro) => macro.mesoRegionIds)
    .filter((id) => id !== nation.capitalMesoId && world.mesoRegions.find((region) => region.id === id)?.type === "land").slice(0, count);
  world.annexations = new Map(ids.map((id) => [id, { owner: nation.id, resistance }]));
  return { world, nation, ids };
}

function review(world: ReturnType<typeof scene>["world"], year: number) {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36;
  updateGovernorates(world);
}

test("too few annexed districts found no governorate", () => {
  const { world, nation } = scene(0.6, GOVERNORATE_MIN_DISTRICTS - 1);
  review(world, 1);
  assert.equal(getGovernorates(world, nation.id).length, 0);
});

test("annexed districts become a named governorate once, run by a governor", () => {
  const { world, nation, ids } = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  review(world, 1);
  const [governorate] = getGovernorates(world, nation.id);
  assert(governorate);
  assert.deepEqual(governorate.regionIds, [...ids].sort());
  assert.match(governorate.name, /^[A-Za-z]+$/);
  assert(governorate.loyalty > 0);
  review(world, 2);
  assert.equal(getGovernorates(world, nation.id).length, 1);
  observeChronicle(world, chronicle);
  const headline = chronicle.entries.find((entry) => entry.kind === "governorate-founded");
  assert(headline);
  assert.equal(headline.names.length, 4);
});

test("a settled governorate is integrated and removed", () => {
  const { world, nation } = scene(0.6);
  review(world, 1);
  for (const state of world.annexations!.values()) state.resistance = 0.01;
  review(world, 2);
  assert.equal(getGovernorates(world, nation.id).length, 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Governorate integrated in ")));
});

test("a disloyal governorate revolts and its owner concedes or cracks down", () => {
  const { world, nation } = scene(0.95);
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 100, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  review(world, 1);
  for (let year = 2; year < 120 && !(world.events ?? []).some((event) => event.message.startsWith("Governorate revolt in ")); year++) {
    for (const state of world.annexations!.values()) state.resistance = 0.95;
    review(world, year);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Governorate revolt in ")));
  assert((world.events ?? []).some((event) => /^Governorate (self-rule|crackdown) in /.test(event.message)));
});

test("a governorate that revolts repeatedly breaks away as a new nation", () => {
  const { world, nation } = scene(0.95);
  world.domesticUnrest = { byNationId: new Map([[nation.id, { pressure: 100, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  const before = world.nations.length;
  review(world, 1);
  for (let year = 2; year < 300 && world.nations.length === before; year++) {
    for (const state of world.annexations!.values()) state.resistance = 0.95;
    world.domesticUnrest!.byNationId.get(nation.id)!.pressure = 100;
    review(world, year);
  }
  assert.equal(world.nations.length, before + 1);
  assert((world.events ?? []).some((event) => event.message.startsWith("Governorate independence ")));
  assert.equal(world.governorates!.size, 0);
  const founded = world.nations[world.nations.length - 1]!;
  assert(founded.macroRegionIds.length > 0);
});
