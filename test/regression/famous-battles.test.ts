// Verifies famous battles: a bloody clash is named once after its district and remembered.
import assert from "node:assert/strict";
import test from "node:test";
import { createUnitForType } from "../../src/sim/create-units";
import { createUnitId } from "../../src/sim/unit";
import { BATTLE_MARKER_DAYS, getFamousBattleAge, ROUT_DESERTION, AMBITION_VICTORIES, BATTLE_MORALE_SWING, FAMOUS_BATTLE_LOSSES, updateFamousBattles } from "../../src/sim/famous-battles";
import { createBattleId, type BattleState } from "../../src/sim/battles";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

function makeBattle(world: ReturnType<typeof createSeededWorld>, losses: number): BattleState {
  const [mesoId, ownerId] = [...getOwnerByMesoId(world)][0]!;
  const other = world.nations.find((nation) => nation.id !== ownerId)!;
  return { id: createBattleId(0), mesoId, attackerNationId: other.id, defenderNationId: ownerId, startedAtFastTick: 5, lastActiveFastTick: 5,
    attackDirectionCount: 1, attackSourceRegionIds: [], attackStrengthBySourceRegion: new Map(), multiDirectionModifier: 1,
    attackerOrganizationLoss: 0, defenderOrganizationLoss: 0, attackerManpowerLoss: losses / 2, defenderManpowerLoss: losses / 2 };
}

test("a battle is named once its losses pass the threshold", () => {
  const world = createSeededWorld({ quick: true });
  world.battles = [makeBattle(world, FAMOUS_BATTLE_LOSSES - 100)];
  updateFamousBattles(world);
  assert.equal(world.famousBattles?.length ?? 0, 0);
  world.battles = [makeBattle(world, FAMOUS_BATTLE_LOSSES + 100)];
  updateFamousBattles(world);
  updateFamousBattles(world);
  assert.equal(world.famousBattles!.length, 1);
  assert.equal(world.events!.filter((event) => event.message.startsWith("Battle of ")).length, 1);
});

test("the side that bled less is heartened and the other side unsettled", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const battle = makeBattle(world, FAMOUS_BATTLE_LOSSES + 100);
  battle.attackerManpowerLoss = 20;
  battle.defenderManpowerLoss = FAMOUS_BATTLE_LOSSES;
  getDomesticUnrest(world, battle.attackerNationId).pressure = 20;
  getDomesticUnrest(world, battle.defenderNationId).pressure = 20;
  world.battles = [battle];
  const unit = createUnitForType(createUnitId(world.unitIdCounter++), battle.defenderNationId, battle.mesoId, "Infantry");
  world.units = [unit];
  const manpower = unit.manpower;
  updateFamousBattles(world);
  assert(Math.abs(unit.manpower - manpower * (1 - ROUT_DESERTION)) < 1e-6, "the loser's army deserts in the rout");
  assert.equal(getDomesticUnrest(world, battle.attackerNationId).pressure, 20 - BATTLE_MORALE_SWING);
  assert.equal(getDomesticUnrest(world, battle.defenderNationId).pressure, 20 + BATTLE_MORALE_SWING);
});

test("a nation that wins several famous battles in a row sees its general grow ambitious", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  for (let i = 0; i < AMBITION_VICTORIES; i++) {
    const battle = makeBattle(world, FAMOUS_BATTLE_LOSSES + 100);
    battle.startedAtFastTick = 5 + i;
    battle.attackerManpowerLoss = 50;
    battle.defenderManpowerLoss = FAMOUS_BATTLE_LOSSES + i * 100;
    world.battles = [battle];
    updateFamousBattles(world);
  }
  assert.equal(world.events!.filter((event) => event.message.startsWith("General's ambition")).length, 1);
});

test("a famous battle's map marker fades over twenty-five years", () => {
  const world = createSeededWorld({ quick: true });
  world.battles = [makeBattle(world, FAMOUS_BATTLE_LOSSES + 100)];
  updateFamousBattles(world);
  const battle = world.famousBattles![0]!;
  assert.equal(getFamousBattleAge(world, battle), 0);
  world.time.fastTick += BATTLE_MARKER_DAYS * 2;
  assert.equal(getFamousBattleAge(world, battle), 1);
});

test("a later battle between the same nations is famous only if bloodier than the recent record", () => {
  const world = createSeededWorld({ quick: true });
  world.battles = [makeBattle(world, FAMOUS_BATTLE_LOSSES + 100)];
  updateFamousBattles(world);
  const smaller = makeBattle(world, FAMOUS_BATTLE_LOSSES + 50);
  smaller.startedAtFastTick = 99;
  world.battles = [smaller];
  updateFamousBattles(world);
  assert.equal(world.famousBattles!.length, 1);
  const bloodier = makeBattle(world, FAMOUS_BATTLE_LOSSES + 500);
  bloodier.startedAtFastTick = 120;
  world.battles = [bloodier];
  updateFamousBattles(world);
  assert.equal(world.famousBattles!.length, 2);
});
