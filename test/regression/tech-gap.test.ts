// Verifies that a research lead decides battles even against a numerically larger, backward army.
import assert from "node:assert/strict";
import test from "node:test";
import { createBattleId, resolveBattle, type BattleState } from "../../src/sim/battles";
import { createUnitForType } from "../../src/sim/create-units";
import { designFromResearch, emptyResearchLevels } from "../../src/sim/research";
import { getTechGapEdge } from "../../src/sim/tech-gap";
import { createUnitId, type UnitState } from "../../src/sim/unit";
import { createMesoRegionId } from "../../src/worldgen/meso-region";
import type { NationId } from "../../src/worldgen/nation";

function fieldArmy(id: number, nation: string, level: number, count: number): UnitState[] {
  const levels = emptyResearchLevels();
  for (const key of Object.keys(levels) as (keyof typeof levels)[]) levels[key] = level;
  return Array.from({ length: count }, (_, index) => {
    const unit = createUnitForType(createUnitId(id + index), nation as NationId, createMesoRegionId(0), "Infantry");
    unit.design = designFromResearch(nation as NationId, levels, "Infantry");
    return unit;
  });
}

/** Fights to the end and returns true when the advanced side wins. */
function advancedWins(gap: number, backwardCount: number, advancedCount = 4): boolean {
  const advanced = fieldArmy(0, "nation-a", gap, advancedCount), backward = fieldArmy(100, "nation-b", 0, backwardCount);
  const battle: BattleState = {
    id: createBattleId(0), mesoId: createMesoRegionId(0), attackerNationId: "nation-a" as NationId, defenderNationId: "nation-b" as NationId,
    startedAtFastTick: 0, lastActiveFastTick: 0, attackDirectionCount: 1,
    attackSourceRegionIds: [], attackStrengthBySourceRegion: new Map(), multiDirectionModifier: 1,
    attackerOrganizationLoss: 0, defenderOrganizationLoss: 0, attackerManpowerLoss: 0, defenderManpowerLoss: 0,
  };
  const removed = new Set<ReturnType<typeof createUnitId>>();
  for (let tick = 0; tick < 5000; tick++) {
    const result = resolveBattle(battle, advanced, backward, removed, tick);
    if (!result) return advanced.some((unit) => !removed.has(unit.id));
    if (result.attackerWon) return true;
    if (advanced.every((unit) => removed.has(unit.id))) return false;
  }
  return false;
}

test("the edge grows with the research lead and is absent without one", () => {
  assert.equal(getTechGapEdge(3, 3), 1);
  assert.equal(getTechGapEdge(2, 5), 1);
  assert(getTechGapEdge(6, 0) > getTechGapEdge(3, 0));
});

test("a three-generation lead beats 2.5 times the units, and six generations beat 4.5 times", () => {
  assert(advancedWins(3, 100, 40));
  assert(advancedWins(6, 180, 40));
});

test("the lead is not absolute: far larger forces still win", () => {
  assert.equal(advancedWins(3, 130, 40), false);
  assert.equal(advancedWins(1, 80, 40), false);
});

test("equal technology is decided by numbers alone", () => {
  assert.equal(advancedWins(0, 41, 40), false);
  assert(advancedWins(0, 39, 40));
});
