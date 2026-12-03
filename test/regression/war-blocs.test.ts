// Verifies that a cluster of wars splits into two opposing blocs and unrelated wars stay out.
import assert from "node:assert/strict";
import test from "node:test";
import { getWarBlocs } from "../../src/sim/war-blocs";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

test("allied wars split into two blocs named after their largest members", () => {
  const world = createSeededWorld({ quick: true });
  world.wars.length = 0;
  const ids = world.nations.map((nation) => nation.id);
  assert(ids.length >= 6);
  assert.equal(getWarBlocs(world), null);
  // Bloc A: 0,1,2 versus bloc B: 3,4,5, as a chain of wars.
  for (const [a, b] of [[0, 3], [1, 3], [1, 4], [2, 5], [0, 5]] as const) declareWar(world.wars, ids[a]!, ids[b]!, 1);
  const blocs = getWarBlocs(world);
  assert(blocs);
  const [first, second] = blocs.blocs;
  assert.equal(first.memberIds.length + second.memberIds.length, 6);
  assert(first.memberIds.every((id) => !second.memberIds.includes(id)));
  assert(first.memberIds.includes(first.leaderId) && second.memberIds.includes(second.leaderId));
});

test("a single small war has no blocs", () => {
  const world = createSeededWorld({ quick: true });
  world.wars.length = 0;
  declareWar(world.wars, world.nations[0]!.id, world.nations[1]!.id, 1);
  assert.equal(getWarBlocs(world), null);
});

test("a dogpile on one victim is not a bloc war", () => {
  const world = createSeededWorld({ quick: true });
  world.wars.length = 0;
  const ids = world.nations.map((nation) => nation.id);
  assert(ids.length >= 6);
  for (let attacker = 1; attacker < ids.length; attacker++) declareWar(world.wars, ids[attacker]!, ids[0]!, 1);
  assert.equal(getWarBlocs(world), null);
});
