// Verifies that rulers age, die with an epithet and are succeeded, once per year and deterministically.
import assert from "node:assert/strict";
import test from "node:test";
import { drawRulerName, judgeReign, updateRulers } from "../../src/sim/rulers";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return world;
}

function advance(world: ReturnType<typeof scene>, year: number) {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36 + 10;
  updateRulers(world);
}

test("ruler names are deterministic Latin-alphabet names", () => {
  const world = scene();
  assert.equal(drawRulerName(world, "nation-0", 3), drawRulerName(world, "nation-0", 3));
  assert.match(drawRulerName(world, "nation-0", 3), /^[A-Za-z]+$/);
});

test("rulers are installed once and later die with an epithet and an heir", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  const first = nation.ruler!;
  assert(first);
  assert.equal(nation.rulerCount, 1);
  advance(world, 1);
  assert.equal(nation.ruler, first);
  advance(world, first.diesYear + 1);
  assert.notEqual(nation.ruler, first);
  assert.equal(nation.rulerCount, 2);
  const messages = (world.events ?? []).filter((event) => event.nationIds.includes(nation.id)).map((event) => event.message);
  assert(messages.some((message) => /^Ruler died in .+: \w+ the \w+ after \d+ years\.$/.test(message)));
  assert(messages.some((message) => message.startsWith("Succession")));
});

test("a reign's record decides the epithet", () => {
  const world = scene();
  const nation = world.nations[0]!;
  advance(world, 1);
  const ruler = { ...nation.ruler! };
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: Math.ceil(nation.macroRegionIds.length / 1.5) }), "conqueror");
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: nation.macroRegionIds.length * 2 }), "hapless");
  assert.equal(judgeReign(world, nation, { ...ruler, startCapitalFalls: nation.capitalFallCount - 1 }), "unlucky");
  assert.equal(judgeReign(world, nation, { ...ruler, startLand: nation.macroRegionIds.length }), "steady");
});

test("the chronicle records the ruler's name and epithet", () => {
  const world = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  advance(world, 1);
  advance(world, world.nations[0]!.ruler!.diesYear + 1);
  observeChronicle(world, chronicle);
  const died = chronicle.entries.find((entry) => entry.kind === "ruler-died");
  assert(died);
  assert.equal(died.names.length, 4);
  assert.match(died.text, /died after \d+ years on the throne/);
});

test("a ruler can be slain when the capital falls and is replaced at once", () => {
  const world = scene();
  advance(world, 1);
  let slain = 0;
  for (const nation of world.nations) {
    const before = nation.ruler!;
    for (let fall = 1; fall < 40 && nation.ruler === before; fall++) {
      nation.capitalFallCount += 1;
      advance(world, 1);
    }
    if (nation.ruler !== before) slain += 1;
  }
  assert(slain > 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Ruler slain in ")));
});

test("some successions shift the nation's doctrine and announce it", () => {
  const world = scene();
  advance(world, 1);
  let shifted = 0;
  for (const nation of world.nations) {
    const before = nation.character?.doctrine;
    for (let fall = 1; fall < 80; fall++) {
      nation.capitalFallCount += 1;
      advance(world, 1);
      if (nation.character && nation.character.doctrine !== before) { shifted += 1; break; }
    }
  }
  assert(shifted > 0);
  assert((world.events ?? []).some((event) => /^Doctrine shift in .+ path\.$/.test(event.message)));
});

test("a disputed succession can drag a royal in-law into a war of succession", async () => {
  const { getAdjacentNationPairs } = await import("../../src/sim/world-cache");
  const { getRelation } = await import("../../src/sim/diplomacy");
  const world = scene();
  advance(world, 1);
  const [a, b] = getAdjacentNationPairs(world)[0]!;
  const nation = world.nations.find((item) => item.id === a)!;
  for (let year = 2; year < 400 && !world.wars.some((war) => war.cause === "succession"); year++) {
    getRelation(world, a, b).treaties = [{ type: "dynastic", expiresAtSlowTick: Number.MAX_SAFE_INTEGER }];
    nation.ruler!.diesYear = year;
    advance(world, year);
  }
  const war = world.wars.find((item) => item.cause === "succession");
  assert(war);
  assert.equal(war.aggressorId, b);
  assert.equal(war.defenderId, a);
});
