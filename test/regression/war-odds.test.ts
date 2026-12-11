// Verifies that war odds count what can cross the sea and the research gap.
import assert from "node:assert/strict";
import test from "node:test";
import { createSeededWorld } from "../helpers/seeded-world";
import { getWarOddsModifier, MINIMUM_SEALIFT_SHARE } from "../../src/sim/war-odds";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";

test("an overseas attacker without transports counts only part of its army", () => {
  const world = createSeededWorld({ seed: 101, width: 640, height: 360, quick: true });
  world.units = world.units.filter((unit) => unit.domain === "land");
  const adjacent = new Set(getAdjacentNationPairs(world).map(([a, b]) => `${a}|${b}`));
  const ids = world.nations.map((nation) => nation.id);
  const far = ids.flatMap((a) => ids.map((b) => [a, b] as const)).find(([a, b]) => a !== b && !adjacent.has(`${a}|${b}`) && !adjacent.has(`${b}|${a}`))!;
  const near = getAdjacentNationPairs(world)[0]!;
  assert.ok(Math.abs(getWarOddsModifier(world, far[0], far[1]) - MINIMUM_SEALIFT_SHARE) < 1e-9);
  assert.equal(getWarOddsModifier(world, near[0], near[1]), 1);
});

test("a research lead raises the odds of the advanced side", () => {
  const world = createSeededWorld({ seed: 101, width: 640, height: 360, quick: true });
  const [a, b] = getAdjacentNationPairs(world)[0]!;
  for (const unit of world.units) if (unit.nationId === a && unit.domain === "land") {
    unit.design = { family: unit.type, levels: { firepower: 4, reliability: 4, handling: 4, armor: 4 } } as unknown as typeof unit.design;
  }
  world.time.fastTick += 1;
  assert.ok(getWarOddsModifier(world, a, b) > 1.5);
  assert.ok(getWarOddsModifier(world, b, a) < 1);
});
