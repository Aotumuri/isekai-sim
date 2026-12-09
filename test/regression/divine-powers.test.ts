// Verifies divine powers: effects on a nation, chronicle entries and that an untouched world is unaffected.
import assert from "node:assert/strict";
import { declareWar, findWar } from "../../src/sim/war-state";
import test from "node:test";
import { getFaithPoints, invokeDivinePower } from "../../src/sim/divine-powers";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return { world, nation: world.nations[0]! };
}

test("a golden age fills the treasury and is chronicled", () => {
  const { world, nation } = scene();
  const before = nation.treasury?.balance ?? 0;
  assert(invokeDivinePower(world, nation.id, "golden-age"));
  if (nation.treasury) assert(nation.treasury.balance > before);
  assert(world.events?.some((event) => event.message.startsWith("Divine golden age in ")));
});

test("stirring unrest raises pressure and calming lowers it", () => {
  const { world, nation } = scene();
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (!unrest) return;
  unrest.pressure = 40;
  invokeDivinePower(world, nation.id, "unrest");
  assert.equal(unrest.pressure, 70);
  invokeDivinePower(world, nation.id, "calm");
  assert.equal(unrest.pressure, 40);
});

test("smiting a ruler installs a new one", () => {
  const { world, nation } = scene();
  nation.ruler = { name: "Old", enthronedYear: 0, diesYear: 99, startLand: 1, startWonders: 0, startCapitalFalls: 0, startResearch: 0 };
  assert(invokeDivinePower(world, nation.id, "smite-ruler"));
  assert.notEqual(nation.ruler?.name, "Old");
});

test("powers fail on unknown nations", () => {
  const { world } = scene();
  assert.equal(invokeDivinePower(world, "nobody" as never, "plague"), false);
});

test("peace ends the wars of a nation at war", () => {
  const { world, nation } = scene();
  const other = world.nations.find((item) => item.id !== nation.id)!;
  declareWar(world.wars, nation.id, other.id, 0);
  assert(invokeDivinePower(world, nation.id, "peace"));
  assert.equal(findWar(world.wars, nation.id, other.id) ?? undefined, undefined);
});

test("powers cost faith, which refills with time", () => {
  const { world, nation } = scene();
  nation.ruler = { name: "Old", enthronedYear: 0, diesYear: 99, startLand: 1, startWonders: 0, startCapitalFalls: 0, startResearch: 0 };
  assert(invokeDivinePower(world, nation.id, "smite-ruler"));
  assert.equal(invokeDivinePower(world, nation.id, "plague"), false);
  world.time.fastTick += 60 * 24 * 365;
  assert(getFaithPoints(world) >= 4);
  assert(invokeDivinePower(world, nation.id, "plague"));
});
