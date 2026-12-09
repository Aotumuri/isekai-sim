// Verifies the leaderboards used by the rankings tab.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { getResearchPortfolio } from "../../src/sim/research";
import { getNationRankings, RANKING_CATEGORIES } from "../../src/sim/nation-rankings";

test("returns one ranking per category with bounded, descending rows", () => {
  const world = createSocietyWorld();
  const rankings = getNationRankings(world, 3);
  assert.deepEqual(rankings.map((ranking) => ranking.category), [...RANKING_CATEGORIES]);
  for (const ranking of rankings) {
    assert.ok(ranking.entries.length <= 3);
    for (let i = 1; i < ranking.entries.length; i += 1) assert.ok(ranking.entries[i - 1]!.value >= ranking.entries[i]!.value);
  }
  const territory = rankings.find((ranking) => ranking.category === "territory")!;
  assert.ok(territory.entries.length > 0);
});

test("ranks the nation with the highest research level first in technology", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  const levels = getResearchPortfolio(world, b!.id).levels;
  levels.firepower = 9;
  const technology = getNationRankings(world, 5).find((ranking) => ranking.category === "technology")!;
  assert.equal(technology.entries[0]?.nationId, b!.id);
  assert.notEqual(a!.id, b!.id);
});

test("lists a wonder holder in the wonders ranking", () => {
  const world = createSocietyWorld();
  world.nations[0]!.wonders = ["Great Library"];
  const wonders = getNationRankings(world, 5).find((ranking) => ranking.category === "wonders")!;
  assert.equal(wonders.entries[0]?.nationId, world.nations[0]!.id);
  assert.equal(wonders.entries[0]?.value, 1);
});
