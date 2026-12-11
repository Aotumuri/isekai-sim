// Verifies that surrender only counts the losses of the current war.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { declareWar } from "../../src/sim/war-state";
import { updateSurrender } from "../../src/sim/surrender";
import { getMacroAdjacency, getMesoById } from "../../src/sim/world-cache";
import type { NationId } from "../../src/worldgen/nation";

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
  const adjacency = getMacroAdjacency(world);
  const owners = new Map(world.macroRegions.map((macro) => [macro.id, macro.nationId]));
  moveCapitalAwayFromBorder(world, loser!.id, winner!.id);
  // A border province, so the cession joins the winner's land.
  const held = world.macroRegions.find((macro) => macro.id === loser!.macroRegionIds.find((id) => {
    const macro = world.macroRegions.find((item) => item.id === id)!;
    return !macro.mesoRegionIds.includes(loser!.capitalMesoId) && [...(adjacency.get(id) ?? [])].some((next) => owners.get(next) === winner!.id);
  }))!;
  assert.ok(held, "the fixture needs a non-capital loser province on the winner's border");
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

test("a limited surrender never cedes a province cut off from the victor", () => {
  const world = createSocietyWorld();
  const [winner, loser] = world.nations;
  declareWar(world.wars, winner!.id, loser!.id, world.time.fastTick);
  updateSurrender(world);
  const adjacency = getMacroAdjacency(world);
  const owners = new Map(world.macroRegions.map((macro) => [macro.id, macro.nationId]));
  const inland = loser!.macroRegionIds.map((id) => world.macroRegions.find((item) => item.id === id)!).find((macro) =>
    !macro.mesoRegionIds.includes(loser!.capitalMesoId) && ![...(adjacency.get(macro.id) ?? [])].some((next) => owners.get(next) !== loser!.id));
  assert.ok(inland, "the fixture needs a loser province that does not touch the winner");
  // Half the province, so the surrender stays limited rather than a partition.
  for (const mesoId of inland.mesoRegionIds.slice(0, Math.ceil(inland.mesoRegionIds.length / 2))) world.occupation.mesoById.set(mesoId, winner!.id);
  world.wars[0]!.contributionByNationId.set(winner!.id, 100);
  loser!.capitalFallCount += 3;
  loser!.warCooperation = -1;
  updateSurrender(world);
  assert.equal(inland.nationId, loser!.id, "the landlocked province stays with the loser");
});

/** Moves a nation's capital into a province that does not border the given neighbour. */
function moveCapitalAwayFromBorder(world: ReturnType<typeof createSocietyWorld>, nationId: NationId, neighborId: NationId): void {
  const adjacency = getMacroAdjacency(world);
  const owners = new Map(world.macroRegions.map((macro) => [macro.id, macro.nationId]));
  const nation = world.nations.find((item) => item.id === nationId)!;
  const inner = world.macroRegions.find((macro) => macro.nationId === nationId && ![...(adjacency.get(macro.id) ?? [])].some((next) => owners.get(next) === neighborId));
  if (!inner) return;
  const regions = getMesoById(world);
  const old = regions.get(nation.capitalMesoId);
  if (old?.building === "capital") old.building = "city";
  nation.capitalMesoId = inner.mesoRegionIds[0]!;
  regions.get(nation.capitalMesoId)!.building = "capital";
}
