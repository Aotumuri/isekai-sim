// Verifies the shot selection of the cinematic spectator camera.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { chooseTourShot, clusterFrontLinks, createShotHistory, getWorldBounds } from "../../src/render/cinema-shots";
import { listFrontLinks } from "../../src/render/front-links";
import { declareWar } from "../../src/sim/war-state";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";

test("front links are grouped by distance and ordered by size", () => {
  const link = (x: number, y: number) => ({ from: { x, y }, to: { x: x + 1, y }, fromNationId: "a" as never, toNationId: "b" as never, momentum: 0 });
  const clusters = clusterFrontLinks([link(0, 0), link(500, 500), link(5, 5), link(8, 0)], 50);
  assert.equal(clusters.length, 2);
  assert.equal(clusters[0]!.count, 3);
  assert.deepEqual(clusterFrontLinks([], 50), []);
});

test("the tour shows the whole world in peacetime and rotates through fronts during war", () => {
  const world = createSocietyWorld();
  const history = createShotHistory();
  const peace = chooseTourShot(world, history)!;
  assert.ok(["giant", "overview", "spotlight"].includes(peace.kind));
  assert.ok(getWorldBounds(world));
  const [a, b] = [...getAdjacentNationPairs(world)][0]!;
  declareWar(world.wars, a, b, 0);
  assert.ok(listFrontLinks(world).length > 0);
  const warHistory = createShotHistory();
  const kinds = new Set<string>();
  for (let index = 0; index < 8; index += 1) { const shot = chooseTourShot(world, warHistory); if (shot) kinds.add(shot.kind); if (shot?.kind === "front") assert.equal(typeof shot.momentum, "number"); }
  assert.ok(kinds.has("front") || kinds.has("capital"), `kinds: ${[...kinds]}`);
  assert.ok(warHistory.step >= 8);
});

test("in peacetime the tour spotlights several different nations before repeating", () => {
  const world = createSocietyWorld();
  const history = createShotHistory();
  const spotted = new Set<string>();
  for (let index = 0; index < 12; index += 1) {
    const shot = chooseTourShot(world, history);
    if (shot && (shot.kind === "spotlight" || shot.kind === "giant")) spotted.add(shot.nationIds[0]!);
  }
  assert.ok(spotted.size >= 2, `spotted ${spotted.size}`);
});

test("spectator kinds cover the religion, commerce, colony and government moments and are valid headline kinds", async () => {
  const { CINEMA_HEADLINE_KINDS, TURNING_POINT_KINDS, SNAPSHOT_KINDS } = await import("../../src/app/spectator-kinds");
  const { CHRONICLE_KINDS } = await import("../../src/sim/chronicle");
  for (const kind of ["holy-war", "colony-independence", "hub-captured", "federation-secession"]) assert.ok(CINEMA_HEADLINE_KINDS.has(kind as never), kind);
  for (const kind of [...CINEMA_HEADLINE_KINDS, ...TURNING_POINT_KINDS, ...SNAPSHOT_KINDS]) assert.ok((CHRONICLE_KINDS as readonly string[]).includes(kind), `unknown kind ${kind}`);
});

test("a marching column and a sailing fleet can be the subject of a shot", () => {
  const world = createSocietyWorld();
  const region = world.mesoRegions[0]!;
  const other = world.mesoRegions[1]!;
  const base = { nationId: world.nations[0]!.id, regionId: region.id, cargoUnits: [], equipment: [], moveTargetId: other.id, combatPower: 5, manpower: 100 };
  world.units.push({ ...base, id: "unit-x1", type: "Infantry", domain: "land" } as never, { ...base, id: "unit-x2", regionId: other.id, moveTargetId: region.id, type: "CombatShip", domain: "naval" } as never);
  const kinds = new Set<string>();
  const history = createShotHistory();
  for (let index = 0; index < 20; index += 1) { history.recentCenters.length = 0; const shot = chooseTourShot(world, history); if (shot) kinds.add(shot.kind); }
  assert.ok(kinds.has("army") && kinds.has("fleet"), `kinds: ${[...kinds]}`);
});
