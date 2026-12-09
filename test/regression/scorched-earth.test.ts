// Verifies scorched earth: a resistance-sworn owner eventually burns an occupied non-capital city; an unsworn one never does.
import assert from "node:assert/strict";
import test from "node:test";
import { updateScorchedEarth } from "../../src/sim/scorched-earth";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("only a pledged owner burns its occupied city, never the capital", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [attacker, defender] = [world.nations[0]!, world.nations[1]!];
  attacker.macroRegionIds = [...attacker.macroRegionIds, ...Array(defender.macroRegionIds.length * 2).fill(attacker.macroRegionIds[0]!)];
  declareWar(world.wars, attacker.id, defender.id, 0);
  const regions = getMesoById(world), owners = getOwnerByMesoId(world);
  const city = [...owners].find(([id, owner]) => owner === defender.id && regions.get(id)!.building === "city" && id !== defender.capitalMesoId)?.[0];
  assert(city, "the defender needs a non-capital city");
  world.occupation.mesoById.set(city, attacker.id);
  world.time.slowTick = 36; world.time.fastTick = 365;
  // Without a pledge nothing burns.
  world.resistancePledges = [{ warId: world.wars[0]!.id, nationId: null, enemyId: attacker.id }];
  for (let year = 1; year < 60; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateScorchedEarth(world); }
  assert.equal(regions.get(city)!.building, "city");
  world.resistancePledges = [{ warId: world.wars[0]!.id, nationId: defender.id, enemyId: attacker.id }];
  for (let year = 60; year < 400 && regions.get(city)!.building === "city"; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateScorchedEarth(world); }
  assert.equal(regions.get(city)!.building, null);
  assert.equal(regions.get(defender.capitalMesoId)!.building, "capital");
});
