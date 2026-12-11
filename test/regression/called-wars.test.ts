// Verifies that wars joined through calls end with the war that called them.
import assert from "node:assert/strict";
import test from "node:test";
import { createSeededWorld } from "../helpers/seeded-world";
import { createSimulationSettings } from "../../src/sim/simulation-settings";

/** A small world with enough nations for distant alliances. */
function createManyNationWorld() {
  const world = createSeededWorld({ seed: 101, width: 640, height: 360, quick: true });
  world.settings = createSimulationSettings();
  return world;
}
import { declareWar } from "../../src/sim/war-state";
import { linkCalledWar, updateCalledWarEndings } from "../../src/sim/called-wars";
import { getWarList } from "../../src/sim/war-list";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";

test("joined wars link to the root war and end with it", () => {
  const world = createManyNationWorld();
  const [a, b, c, d] = world.nations;
  const root = declareWar(world.wars, a!.id, b!.id, 0)!;
  declareWar(world.wars, c!.id, a!.id, 0);
  const joined = linkCalledWar(world, c!.id, a!.id, root)!;
  assert.equal(joined.parentWarId, root.id);
  declareWar(world.wars, d!.id, c!.id, 0);
  const chained = linkCalledWar(world, d!.id, c!.id, joined)!;
  assert.equal(chained.parentWarId, root.id, "a call made for a joined war points at the root");
  world.wars = world.wars.filter((war) => war !== root);
  assert.equal(updateCalledWarEndings(world), 2);
  assert.equal(world.wars.length, 0);
});

test("nominal wars between nations without a land border are folded into their root in the war list", () => {
  const world = createManyNationWorld();
  const adjacent = new Set(getAdjacentNationPairs(world).map(([x, y]) => `${x}|${y}`));
  const ids = world.nations.map((nation) => nation.id);
  const pair = ids.flatMap((x) => ids.map((y) => [x, y] as const)).find(([x, y]) => x !== y && !adjacent.has(`${x}|${y}`) && !adjacent.has(`${y}|${x}`));
  assert.ok(pair, "the fixture needs two nations without a shared border");
  const [far, enemy] = pair;
  const other = ids.find((id) => id !== far && id !== enemy)!;
  const root = declareWar(world.wars, enemy, other, 0)!;
  declareWar(world.wars, far, enemy, 0);
  assert.equal(linkCalledWar(world, far, enemy, root)!.nominal, true);
  const list = getWarList(world, 5);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.nominalAllyWars, 1);
});
