// Verifies revolutionary waves across borders and monarchs' pre-emptive reforms.
import assert from "node:assert/strict";
import test from "node:test";
import { getDomesticUnrest, getOverstretchUnrest, REVOLUTIONARY_WAVE_UNREST, spreadRevolutionaryWave } from "../../src/sim/domestic-unrest";
import { installSubjectGovernment } from "../../src/sim/subject-governments";
import { checkReform, installHeir, REFORM_MAX_UNREST, REFORM_MIN_UNREST, VASSAL_EMBOLDEN_UNREST } from "../../src/sim/rulers";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return world;
}

test("a revolution stirs unrest in the nations that border the parent", () => {
  const world = scene();
  const [parent, neighbor] = getAdjacentNationPairs(world)[0]!;
  const rebel = world.nations.find((nation) => nation.id !== parent && nation.id !== neighbor)!;
  getDomesticUnrest(world, neighbor).pressure = 10;
  spreadRevolutionaryWave(world, parent, rebel.id);
  assert.equal(getDomesticUnrest(world, neighbor).pressure, 10 + REVOLUTIONARY_WAVE_UNREST);
  assert(world.events!.some((event) => event.message.startsWith("Revolutionary wave: ")));
});

test("a restless monarch eventually concedes reforms that calm the realm", () => {
  const world = scene();
  const nation = world.nations[0]!;
  nation.politics = { ...(nation.politics ?? ({} as never)), system: "monarchy" } as never;
  const ruler = { name: "Aldis", enthronedYear: 0, diesYear: 99, startLand: 1, startWonders: 0, startCapitalFalls: 0, startResearch: 0 };
  let reformed = false;
  for (let year = 1; year < 300 && !reformed; year++) {
    getDomesticUnrest(world, nation.id).pressure = (REFORM_MIN_UNREST + REFORM_MAX_UNREST) / 2;
    reformed = checkReform(world, nation, ruler, year);
  }
  assert(reformed);
  assert(getDomesticUnrest(world, nation.id).pressure < REFORM_MIN_UNREST + 30);
  assert(world.events!.some((event) => /^(Constitutional reform|Reform) in /.test(event.message)));
});

test("calm realms are never reformed", () => {
  const world = scene();
  const nation = world.nations[0]!;
  nation.politics = { ...(nation.politics ?? ({} as never)), system: "monarchy" } as never;
  const ruler = { name: "Aldis", enthronedYear: 0, diesYear: 99, startLand: 1, startWonders: 0, startCapitalFalls: 0, startResearch: 0 };
  getDomesticUnrest(world, nation.id).pressure = 5;
  for (let year = 1; year < 200; year++) assert.equal(checkReform(world, nation, ruler, year), false);
});

test("a disputed succession in an overlord raises unrest in its vassals", () => {
  const world = scene();
  const [overlord, vassal] = world.nations;
  installSubjectGovernment(world, overlord!.id, vassal!.id);
  getDomesticUnrest(world, vassal!.id).pressure = 0;
  installHeir(world, overlord!, 10, 100);
  assert(getDomesticUnrest(world, vassal!.id).pressure >= VASSAL_EMBOLDEN_UNREST);
  assert(world.events!.some((event) => event.message.startsWith("Vassals stir: ")));
});

test("only nations holding more than their share of the world are overstretched", () => {
  assert.equal(getOverstretchUnrest(30, 100), 0);
  assert.equal(getOverstretchUnrest(40, 100), 0);
  assert(getOverstretchUnrest(70, 100) > getOverstretchUnrest(50, 100));
  assert.equal(getOverstretchUnrest(10, 0), 0);
});
