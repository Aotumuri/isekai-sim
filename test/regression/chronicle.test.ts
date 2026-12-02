import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { declareWar } from "../../src/sim/war-state";
import { createSocietyWorld } from "../helpers/society-world";

test("chronicle records war declarations and endings after the baseline", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.length, 0);
  const [a, b] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, world.time.fastTick)!;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "war-declared");
  world.wars.splice(world.wars.indexOf(war), 1);
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "war-ended");
  const version = chronicle.version;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.version, version);
});

test("chronicle reports a nation that loses all territory", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.nations[0]!.macroRegionIds = [];
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "nation-fell");
});

test("chronicle reports a fallen capital", () => {
  const world = createSocietyWorld();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.nations[0]!.capitalFallCount += 1;
  observeChronicle(world, chronicle);
  assert.equal(chronicle.entries.at(-1)?.kind, "capital-fell");
});
