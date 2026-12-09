// Verifies hunger raids: a starving nation sours relations with a well-fed neighbour, once per cooldown.
import assert from "node:assert/strict";
import test from "node:test";
import { FED_COVERAGE, HUNGER_COVERAGE, RAID_TENSION, updateHungerRaids } from "../../src/sim/hunger-raids";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a starving nation raids a well-fed unprotected neighbour", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 1;
  const pair = getAdjacentNationPairs(world).find(([a, b]) => !getRelation(world, a, b).treaties.length);
  assert(pair);
  const [hungry, fed] = pair.map((id) => world.nations.find((nation) => nation.id === id)!);
  assert(hungry!.food && fed!.food, "food state should exist");
  hungry!.food!.rationCoverage = HUNGER_COVERAGE - 0.2;
  fed!.food!.rationCoverage = FED_COVERAGE + 0.1;
  const before = getRelation(world, hungry!.id, fed!.id).tension;
  updateHungerRaids(world);
  assert(getRelation(world, hungry!.id, fed!.id).tension >= before + RAID_TENSION - 0.001 || getRelation(world, hungry!.id, fed!.id).tension === 100);
  assert((world.events ?? []).some((event) => event.message.startsWith("Hunger raids:")));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "raid" && mark.toId), "a raid leaves a map arrow");
  world.time.fastTick += 365; world.time.slowTick += 36;
  const raids = world.events!.filter((event) => event.message.startsWith("Hunger raids:")).length;
  updateHungerRaids(world);
  assert.equal(world.events!.filter((event) => event.message.startsWith("Hunger raids:")).length, raids, "cooldown blocks a repeat within three years");
});
