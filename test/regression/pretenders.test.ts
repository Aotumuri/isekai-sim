// Verifies pretenders: sheltering abroad, the backer's war, coronation after a won war and fading otherwise.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { getNationCharacter } from "../../src/sim/nation-character";
import { raisePretender, updatePretender } from "../../src/sim/pretenders";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { findWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const [throne, backer] = world.nations;
  for (const nation of world.nations) getNationCharacter(world, nation.id).aggression = 0.1;
  getNationCharacter(world, backer!.id).aggression = 0.9;
  getRelation(world, throne!.id, backer!.id).opinion = -30;
  return { world, throne: throne!, backer: backer! };
}

function runUntilWar(world: ReturnType<typeof scene>["world"], throne: ReturnType<typeof scene>["throne"], backerId: string) {
  for (let year = 5; year < 400 && !findWar(world.wars, backerId as never, throne.id); year++) {
    world.time.fastTick = year * 365 + 100;
    updatePretender(world, throne, year);
  }
}

test("a disputed throne's loser shelters at the most hostile aggressive court", () => {
  const { world, throne, backer } = scene();
  raisePretender(world, throne, 3, 1);
  assert.equal(throne.pretender?.backerId, backer.id);
  assert(world.events?.some((event) => event.message.startsWith("Pretender in ")));
  const first = throne.pretender;
  raisePretender(world, throne, 4, 2);
  assert.equal(throne.pretender, first);
});

test("a backer that wins its war crowns the pretender and signs a dynastic tie", () => {
  const { world, throne, backer } = scene();
  raisePretender(world, throne, 3, 1);
  const name = throne.pretender!.name;
  runUntilWar(world, throne, backer.id);
  assert(findWar(world.wars, backer.id, throne.id));
  assert(throne.pretender!.fallsAtWarStart !== undefined);
  throne.capitalFallCount += 1;
  world.wars.length = 0;
  updatePretender(world, throne, 500);
  assert.equal(throne.pretender, undefined);
  assert.equal(throne.ruler?.name, name);
  assert(world.events?.some((event) => event.message.startsWith("Pretender crowned in ")));
});

test("a pretender whose backer fails fades away", () => {
  const { world, throne, backer } = scene();
  raisePretender(world, throne, 3, 1);
  runUntilWar(world, throne, backer.id);
  world.wars.length = 0;
  updatePretender(world, throne, 500);
  assert.equal(throne.pretender, undefined);
  assert(world.events?.some((event) => event.message.startsWith("Pretender faded in ")));
});

test("a throne that loses land to the backer also falls to the pretender", () => {
  const { world, throne, backer } = scene();
  raisePretender(world, throne, 3, 1);
  const name = throne.pretender!.name;
  runUntilWar(world, throne, backer.id);
  throne.macroRegionIds = throne.macroRegionIds.slice(1);
  world.wars.length = 0;
  updatePretender(world, throne, 500);
  assert.equal(throne.ruler?.name, name);
});
