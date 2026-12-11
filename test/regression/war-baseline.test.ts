// Verifies that surrender only counts the losses of the current war.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { declareWar } from "../../src/sim/war-state";
import { updateSurrender } from "../../src/sim/surrender";

test("capital falls from earlier wars do not make a nation surrender in a new one", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  a!.capitalFallCount = 5;
  a!.initialCityCount = 99;
  declareWar(world.wars, b!.id, a!.id, world.time.fastTick);
  updateSurrender(world);
  assert.equal(world.wars.length, 1, "the new war goes on");
  assert.ok(a!.surrenderScore < 0.2, `score ${a!.surrenderScore}`);
  assert.equal(a!.warBaseline?.capitalFalls, 5);
  a!.capitalFallCount = 8;
  updateSurrender(world);
  assert.ok(a!.surrenderScore >= 0.5, `capital falls in this war still count: score ${a!.surrenderScore}`);
});

test("the war baseline is cleared in peace", () => {
  const world = createSocietyWorld();
  const [a, b] = world.nations;
  declareWar(world.wars, a!.id, b!.id, world.time.fastTick);
  updateSurrender(world);
  assert.ok(a!.warBaseline);
  world.wars = [];
  updateSurrender(world);
  assert.equal(a!.warBaseline, undefined);
});

test("a beaten nation with an army left cedes the provinces the enemy holds instead of being carved up", () => {
  const world = createSocietyWorld();
  const [winner, loser] = world.nations;
  assert.ok(loser!.macroRegionIds.length >= 2, "the fixture needs a loser with two provinces");
  declareWar(world.wars, winner!.id, loser!.id, world.time.fastTick);
  updateSurrender(world);
  const held = world.macroRegions.find((macro) => macro.id === loser!.macroRegionIds.find((id) => {
    const macro = world.macroRegions.find((item) => item.id === id)!;
    return !macro.mesoRegionIds.includes(loser!.capitalMesoId);
  }))!;
  // The enemy holds most of one province but well under half of the nation.
  for (const mesoId of held.mesoRegionIds.slice(0, Math.ceil(held.mesoRegionIds.length / 2))) world.occupation.mesoById.set(mesoId, winner!.id);
  world.wars[0]!.contributionByNationId.set(winner!.id, 100);
  loser!.capitalFallCount += 3;
  loser!.warCooperation = -1;
  const before = loser!.macroRegionIds.length;
  updateSurrender(world);
  assert.equal(world.wars.length, 0, "the surrender ends the war");
  assert.equal(loser!.macroRegionIds.length, before - 1, "only the occupied province changes hands");
  assert.equal(held.nationId, winner!.id);
  assert.equal(world.surrenderOutcomes?.cessions, 1);
});
