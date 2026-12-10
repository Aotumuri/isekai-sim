// Verifies border markets: friendly neighbours open one, it pays and warms them, and it closes in war.
import assert from "node:assert/strict";
import test from "node:test";
import { updateBorderMarkets } from "../../src/sim/border-markets";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("friendly neighbours open a market that warms them", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [aId, bId] = getAdjacentNationPairs(world)[0]!;
  const relation = getRelation(world, aId, bId);
  for (let year = 1; year <= 500 && !world.borderMarkets?.length; year++) {
    relation.opinion = 40; relation.tension = 0;
    world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateBorderMarkets(world);
  }
  assert((world.borderMarkets?.length ?? 0) > 0, "a market should open");
  assert((world.events ?? []).some((event) => event.message.startsWith("Border market: ")));
  relation.opinion = 40;
  world.time.slowTick = 900 * 36; world.time.fastTick = 900 * 365;
  updateBorderMarkets(world);
  assert(relation.opinion > 40);
  world.wars = [{ nationAId: aId, nationBId: bId } as never];
  world.time.slowTick = 901 * 36; world.time.fastTick = 901 * 365;
  updateBorderMarkets(world);
  assert(!world.borderMarkets?.some((m) => m.nationAId === aId && m.nationBId === bId));
});
