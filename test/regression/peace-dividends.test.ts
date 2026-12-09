// Verifies peace dividends: a long world peace pays out once, and friendly neighbours hold border fairs.
import assert from "node:assert/strict";
import test from "node:test";
import { BABY_BOOM_GROWTH, LONG_PEACE_CASH, LONG_PEACE_YEARS, updatePeaceDividends } from "../../src/sim/peace-dividends";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createTreasury } from "../../src/sim/treasury";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { declareWar } from "../../src/sim/war-state";
import { getRegionalPopulations } from "../../src/sim/regional-population";
import { createSeededWorld } from "../helpers/seeded-world";

function nextYear(world: ReturnType<typeof createSeededWorld>, year: number): void {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36 + 10;
  updatePeaceDividends(world);
}

test("five peaceful years pay each treasury once and a war restarts the count", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  for (const nation of world.nations) nation.treasury = createTreasury(100);
  const populations = [...getRegionalPopulations(world).values()];
  const peopleBefore = populations.reduce((sum, item) => sum + item.size, 0);
  for (let year = 1; year <= LONG_PEACE_YEARS; year++) nextYear(world, year);
  assert.equal(world.nations[0]!.treasury!.balance, 100 + LONG_PEACE_CASH);
  assert(Math.abs(populations.reduce((sum, item) => sum + item.size, 0) - peopleBefore * (1 + BABY_BOOM_GROWTH)) < 1e-6, "a long peace brings a baby boom");
  assert.equal((world.events ?? []).filter((event) => event.message.startsWith("Long peace:")).length, 1);
  nextYear(world, LONG_PEACE_YEARS + 1);
  assert.equal(world.nations[0]!.treasury!.balance, 100 + LONG_PEACE_CASH, "pays only once");
  declareWar(world.wars, world.nations[0]!.id, world.nations[1]!.id, 0);
  nextYear(world, LONG_PEACE_YEARS + 2);
  assert.equal(world.peaceDividends!.peaceYears, 0);
});

test("friendly neighbours with a grievance hold a border fair over the years", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = getAdjacentNationPairs(world)[0]!;
  const relation = getRelation(world, a, b);
  relation.opinion = 80;
  relation.tension = 0;
  relation.grievance = 50;
  for (let year = 1; year <= 100 && !(world.events ?? []).some((event) => event.message.startsWith("Border fair:")); year++) nextYear(world, year);
  assert((world.events ?? []).some((event) => event.message.startsWith("Border fair:")));
  assert(getRelation(world, a, b).grievance < 50);
});
