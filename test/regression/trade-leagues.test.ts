// Verifies that chains of customs unions found trade leagues that pay a dividend and dissolve when the chain breaks.
import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { getCommerceState, pairKey } from "../../src/sim/commerce-state";
import { getTradeLeagues, LEAGUE_REVIEW_OFFSET, updateTradeLeagues } from "../../src/sim/trade-leagues";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b, c] = world.nations;
  const unions = getCommerceState(world).customsUnions;
  unions.add(pairKey(a!.id, b!.id)); unions.add(pairKey(b!.id, c!.id));
  return { world, a: a!, b: b!, c: c!, unions };
}

function review(world: ReturnType<typeof scene>["world"], year: number) {
  world.time.slowTick = year * 36 + LEAGUE_REVIEW_OFFSET;
  updateTradeLeagues(world);
}

test("a chain of three customs-union partners founds a league that pays a dividend", () => {
  const { world, a } = scene();
  a.treasury!.balance = 0;
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  review(world, 1);
  assert.equal(getTradeLeagues(world).length, 1);
  assert.equal(getTradeLeagues(world)[0]!.memberIds.length, 3);
  assert(a.treasury!.balance > 0);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "league-founded" && entry.names.length === 2));
});

test("a broken chain dissolves the league", () => {
  const { world, a, b, unions } = scene();
  review(world, 1);
  unions.delete(pairKey(a.id, b.id));
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  review(world, 2);
  assert.equal(getTradeLeagues(world).length, 0);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "league-dissolved"));
});

test("two leagues that come to share one chain are merged", () => {
  const { world, a, b } = scene();
  getTradeLeagues(world).push({ id: "x", name: "Old League", memberIds: [a.id, b.id], foundedSlowTick: 0 },
    { id: "y", name: "Other League", memberIds: [b.id], foundedSlowTick: 1 });
  review(world, 1);
  assert.equal(getTradeLeagues(world).length, 1);
  assert.equal(getTradeLeagues(world)[0]!.name, "Old League");
});
