// Verifies border ambition: a strong aggressive neighbour raises tension with a much weaker one, up to a cap.
import assert from "node:assert/strict";
import test from "node:test";
import { AMBITION_TENSION_CAP, AMBITION_TENSION_PER_YEAR, updateBorderAmbition } from "../../src/sim/border-ambition";
import { getRelation } from "../../src/sim/diplomacy";
import { getNationCharacter } from "../../src/sim/nation-character";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a big aggressive nation slowly raises tension with a much smaller neighbour", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.time.slowTick = 1;
  const pair = getAdjacentNationPairs(world).find(([a, b]) => !getRelation(world, a, b).treaties.length)!;
  const [strong, weak] = pair.map((id) => world.nations.find((nation) => nation.id === id)!) as [typeof world.nations[number], typeof world.nations[number]];
  // Give the first nation a clear size lead and a martial character.
  strong.macroRegionIds = [...strong.macroRegionIds, ...Array(weak.macroRegionIds.length * 2).fill(strong.macroRegionIds[0]!)];
  getNationCharacter(world, strong.id).aggression = 0.9;
  const relation = getRelation(world, strong.id, weak.id);
  relation.tension = 0;
  for (let year = 1; year <= 30; year++) {
    world.time.fastTick = year * 365;
    updateBorderAmbition(world);
    if (year === 1) assert.equal(relation.tension, AMBITION_TENSION_PER_YEAR);
  }
  assert.equal(relation.tension, AMBITION_TENSION_CAP);
});
