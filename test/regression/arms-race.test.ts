// Verifies arms races: tense neighbours start one, it escalates tension and unrest, and it ends once relations cool.
import assert from "node:assert/strict";
import test from "node:test";
import { ARMS_RACE_START_TENSION, MAX_ARMS_LEVEL, getArmsRaceUnrest, updateArmsRaces } from "../../src/sim/arms-race";
import { getRelation } from "../../src/sim/diplomacy";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function nextYear(world: ReturnType<typeof createSeededWorld>): void {
  world.time.fastTick += 365;
  world.time.slowTick += 36;
  updateArmsRaces(world);
}

test("tense neighbours start an arms race that escalates and then ends when tension drops", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 1;
  const pair = getAdjacentNationPairs(world).find(([a, b]) => !getRelation(world, a, b).treaties.length);
  assert(pair, "the quick world should have an unbound neighbour pair");
  const [a, b] = pair;
  getRelation(world, a, b).tension = ARMS_RACE_START_TENSION + 10;
  nextYear(world);
  assert.equal(world.armsRaces?.list.length, 1);
  assert(getArmsRaceUnrest(world, a) > 0);
  const before = getRelation(world, a, b).tension;
  nextYear(world);
  assert(getRelation(world, a, b).tension > before - 1, "the race feeds tension");
  for (let i = 0; i < 6; i++) nextYear(world);
  assert(world.armsRaces!.list[0]!.level <= MAX_ARMS_LEVEL);
  getRelation(world, a, b).tension = 0;
  nextYear(world);
  assert.equal(world.armsRaces!.list.length, 0);
  assert.equal(getArmsRaceUnrest(world, a), 0);
  assert(world.events!.some((event) => event.message.startsWith("Arms race ended")));
});

test("arms races stay off when political turbulence is off", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: false });
  world.time.slowTick = 1;
  nextYear(world);
  assert.equal(world.armsRaces, undefined);
});
