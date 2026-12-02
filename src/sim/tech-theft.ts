// Lets the technologically weaker side of a war steal designs from its enemy.
import { getRelation } from "./diplomacy";
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { EQUIPMENT_FAMILIES, FAMILY_RESEARCH_BRANCHES, getResearchCost, getResearchPortfolio, type EquipmentFamily, type ResearchBranch } from "./research";
import { recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Accounting cycles between two espionage attempts by the same nation. */
export const THEFT_INTERVAL_SLOW_TICKS = 90;
/** Percent chance that an attempt steals designs. */
export const THEFT_SUCCESS_PERCENT = 40;
/** Share of the next level's cost that one stolen design is worth. */
export const THEFT_PROGRESS_SHARE = 0.4;
/** Opinion the victim loses toward a thief that was caught. */
export const THEFT_CAUGHT_OPINION_LOSS = 8;

interface TheftTarget { family: EquipmentFamily; branch: ResearchBranch; gap: number }

/**
 * Finds the branch where the victim leads the thief by the most levels.
 *
 * @param world World to read.
 * @param thiefId Nation attempting the theft.
 * @param victimId Nation being spied on.
 * @returns The widest positive gap, or null when the thief trails nowhere.
 */
function findTheftTarget(world: WorldState, thiefId: NationId, victimId: NationId): TheftTarget | null {
  let best: TheftTarget | null = null;
  for (const family of EQUIPMENT_FAMILIES) {
    const thief = getResearchPortfolio(world, thiefId, family), victim = getResearchPortfolio(world, victimId, family);
    for (const branch of FAMILY_RESEARCH_BRANCHES[family]) {
      const gap = victim.levels[branch] - thief.levels[branch];
      if (gap > 0 && gap > (best?.gap ?? 0)) best = { family, branch, gap };
    }
  }
  return best;
}

/**
 * Lets each nation at war with a more advanced enemy attempt to steal its designs or be caught.
 *
 * @param world World to update.
 */
export function updateTechTheft(world: WorldState): void {
  if (!world.settings?.researchEnabled || !world.research) return;
  for (const war of world.wars) {
    if (war.isTest) continue;
    for (const [thiefId, victimId] of [[war.nationAId, war.nationBId], [war.nationBId, war.nationAId]] as const) {
      if (world.time.slowTick % THEFT_INTERVAL_SLOW_TICKS !== identityHash(`${thiefId}:theft`) % THEFT_INTERVAL_SLOW_TICKS) continue;
      const thief = world.nations.find((nation) => nation.id === thiefId), victim = world.nations.find((nation) => nation.id === victimId);
      if (!thief || !victim || !isNationActive(thief) || !isNationActive(victim)) continue;
      const target = findTheftTarget(world, thiefId, victimId);
      if (!target) continue;
      const roll = identityHash(`${world.worldSeed ?? 0}:${thiefId}:${victimId}:spy:${world.time.slowTick}`) % 100;
      if (roll >= THEFT_SUCCESS_PERCENT) {
        const relation = getRelation(world, thiefId, victimId);
        relation.opinion = Math.max(-100, relation.opinion - THEFT_CAUGHT_OPINION_LOSS);
        recordSimulationEvent(world, { category: "research", nationIds: [thiefId, victimId], message: `Espionage: ${thiefId} spies were caught in ${victimId}.` });
        continue;
      }
      const program = getResearchPortfolio(world, thiefId, target.family);
      program.progress[target.branch] += getResearchCost(program, target.branch) * THEFT_PROGRESS_SHARE;
      recordSimulationEvent(world, { category: "research", nationIds: [thiefId, victimId],
        message: `Espionage: ${thiefId} stole ${target.branch} designs from ${victimId}.` });
    }
  }
}
