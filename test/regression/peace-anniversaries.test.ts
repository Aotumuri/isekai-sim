// Verifies peace anniversaries: friends celebrate exactly thirty years after their last war, enemies do not.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { ANNIVERSARY_OPINION, updatePeaceAnniversaries } from "../../src/sim/peace-anniversaries";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("friends celebrate thirty years of peace, enemies do not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [a, b, c] = world.nations;
  world.rivalries = { list: [], warYears: new Map([[`${a!.id}|${b!.id}`, [5]], [`${a!.id}|${c!.id}`, [5]]]), seenWarIds: new Set(), lastYear: 5 };
  const friend = getRelation(world, a!.id, b!.id), foe = getRelation(world, a!.id, c!.id);
  friend.opinion = 40; foe.opinion = -20;
  world.time.slowTick = 34 * 36; world.time.fastTick = 34 * 365;
  updatePeaceAnniversaries(world);
  assert.equal(friend.opinion, 40);
  world.time.slowTick = 35 * 36; world.time.fastTick = 35 * 365;
  updatePeaceAnniversaries(world);
  assert.equal(friend.opinion, 40 + ANNIVERSARY_OPINION);
  assert.equal(foe.opinion, -20);
  assert((world.events ?? []).some((event) => event.message.startsWith("Peace anniversary: ")));
});
