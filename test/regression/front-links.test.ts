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
