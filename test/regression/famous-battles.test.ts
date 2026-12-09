// Verifies famous battles: a bloody clash is named once after its district and remembered.
import assert from "node:assert/strict";
import test from "node:test";
import { FAMOUS_BATTLE_LOSSES, updateFamousBattles } from "../../src/sim/famous-battles";
import { createBattleId, type BattleState } from "../../src/sim/battles";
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
