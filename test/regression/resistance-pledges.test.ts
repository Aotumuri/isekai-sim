// Verifies resistance pledges: an outmatched defender losing ground may vow to fight on, which steels it against peace and ends with the war.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { getResistanceResolve, RESISTANCE_RESOLVE, updateResistancePledges } from "../../src/sim/resistance-pledges";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("an outmatched defender that loses a district can pledge to fight on until the war ends", () => {
  let pledged = false;
  for (let attempt = 0; attempt < 40 && !pledged; attempt++) {
    const world = createSeededWorld({ quick: true });
    world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
    world.worldSeed = (world.worldSeed ?? 0) + attempt;
    world.time.slowTick = 5;
    const [attacker, defender] = [world.nations[0]!, world.nations[1]!];
    attacker.macroRegionIds = [...attacker.macroRegionIds, ...Array(defender.macroRegionIds.length * 2).fill(attacker.macroRegionIds[0]!)];
    const war = declareWar(world.wars, attacker.id, defender.id, 0)!;
    const lost = [...getOwnerByMesoId(world)].find(([, owner]) => owner === defender.id)![0];
    world.occupation.mesoById.set(lost, attacker.id);
    updateResistancePledges(world);
    pledged = getResistanceResolve(world, defender.id, attacker.id) === RESISTANCE_RESOLVE;
    if (!pledged) continue;
    assert.equal(getResistanceResolve(world, attacker.id, defender.id), 0);
    assert((world.events ?? []).some((event) => event.message.startsWith("Resistance pledge: ")));
    world.wars = world.wars.filter((item) => item !== war);
    updateResistancePledges(world);
    assert.equal(getResistanceResolve(world, defender.id, attacker.id), 0);
  }
  assert(pledged, "some defender should pledge");
});

test("a friend answers a pledge by shipping arms to the defender", () => {
  let shipped = false;
  for (let attempt = 0; attempt < 40 && !shipped; attempt++) {
    const world = createSeededWorld({ quick: true });
    world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
    world.worldSeed = (world.worldSeed ?? 0) + attempt;
    world.time.slowTick = 5;
    const [attacker, defender, friend] = [world.nations[0]!, world.nations[1]!, world.nations[2]!];
    attacker.macroRegionIds = [...attacker.macroRegionIds, ...Array(defender.macroRegionIds.length * 2).fill(attacker.macroRegionIds[0]!)];
    friend.resources.weapons = 100;
    getRelation(world, friend.id, defender.id).opinion = 60;
    declareWar(world.wars, attacker.id, defender.id, 0);
    const lost = [...getOwnerByMesoId(world)].find(([, owner]) => owner === defender.id)![0];
    world.occupation.mesoById.set(lost, attacker.id);
    const weapons = defender.resources.weapons;
    updateResistancePledges(world);
    if (getResistanceResolve(world, defender.id, attacker.id) === 0) continue;
    shipped = defender.resources.weapons > weapons;
    assert(friend.resources.weapons < 100);
    assert((world.events ?? []).some((event) => event.message.startsWith("Arms for the resistance: ")));
  }
  assert(shipped, "a friend should ship arms");
});
