// Verifies eternal rivalries: repeated wars between one pair declare a feud that raises tension, and peace years fade it.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { RIVALRY_FADE_YEARS, RIVALRY_WARS, updateRivalries } from "../../src/sim/rivalries";
import { getWeatherYear } from "../../src/sim/harvest-weather";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("two wars between one pair make a rivalry that later fades", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = [world.nations[0]!, world.nations[1]!];
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 100;
  const year = getWeatherYear(world);
  world.rivalries = { list: [], warYears: new Map([[[a.id, b.id].sort().join("|"), Array.from({ length: RIVALRY_WARS }, () => year)]]), seenWarIds: new Set(), lastYear: year - 1 };
  getRelation(world, a.id, b.id).tension = 10;
  updateRivalries(world);
  assert.equal(world.rivalries.list.length, 1);
  assert((world.events ?? []).some((event) => event.message.startsWith("Eternal rivalry: ")));
  world.time.slowTick += 36 * (RIVALRY_FADE_YEARS + 1); world.time.fastTick += 365 * (RIVALRY_FADE_YEARS + 1);
  updateRivalries(world);
  assert.equal(world.rivalries.list.length, 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Rivalry fades: ")));
});

test("a single war that left deep grievance and tension also makes a rivalry", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = [world.nations[0]!, world.nations[1]!];
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 100;
  const year = getWeatherYear(world);
  world.rivalries = { list: [], warYears: new Map([[[a.id, b.id].sort().join("|"), [year]]]), seenWarIds: new Set(), lastYear: year - 1 };
  const relation = getRelation(world, a.id, b.id);
  relation.grievance = 40; relation.tension = 60;
  updateRivalries(world);
  assert.equal(world.rivalries.list.length, 1);
});
