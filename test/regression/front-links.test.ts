// Verifies the front-line contact detection that feeds the front animation.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { findHottestFront, listFrontLinks } from "../../src/render/front-links";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";

test("there are no links in peacetime and enemies that touch produce links", () => {
  const world = createSocietyWorld();
  assert.equal(listFrontLinks(world).length, 0);
  const [a, b] = [...getAdjacentNationPairs(world)][0]!;
  declareWar(world.wars, a, b, 0);
  const links = listFrontLinks(world);
  assert.ok(links.length > 0);
  assert.ok(links.every((link) => link.fromNationId === a && link.toNationId === b));
  assert.equal(listFrontLinks(world), links, "result is cached while nothing changes");
});

test("the hottest front box encloses the links near the densest contact", () => {
  const world = createSocietyWorld();
  const [a, b] = [...getAdjacentNationPairs(world)][0]!;
  declareWar(world.wars, a, b, 0);
  const links = listFrontLinks(world);
  const hot = findHottestFront(links, 1e9)!;
  assert.equal(hot.count, links.length);
  assert.ok(hot.box.maxX >= hot.box.minX);
  assert.equal(findHottestFront([], 100), null);
});

test("momentum follows who holds more of the enemy's land and maps to a colour ramp", async () => {
  const { getMomentumColor } = await import("../../src/render/draw/front-pulse");
  const world = createSocietyWorld();
  const [a, b] = [...getAdjacentNationPairs(world)][0]!;
  const war = declareWar(world.wars, a, b, 0)!;
  assert.equal(listFrontLinks(world)[0]!.momentum, 0);
  const owned = world.macroRegions.filter((macro) => macro.nationId === war.defenderId).flatMap((macro) => macro.mesoRegionIds);
  for (const id of owned.slice(0, 3)) world.occupation.mesoById.set(id, war.aggressorId);
  world.occupation.version += 1;
  assert.ok(listFrontLinks(world).every((link) => link.momentum > 0));
  assert.equal(getMomentumColor(0), 0xffb040);
  assert.equal(getMomentumColor(1), 0xff3b2a);
  assert.equal(getMomentumColor(-1), 0x4aa8ff);
});

test("the defender's counter-stream thins as the attacker wins but never disappears", async () => {
  const { getCounterDotCount } = await import("../../src/render/draw/front-pulse");
  assert.equal(getCounterDotCount(-1), 3);
  assert.equal(getCounterDotCount(0), 2);
  assert.equal(getCounterDotCount(1), 1);
});
