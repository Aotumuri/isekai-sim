// Rewards quiet years: a long world peace fills the treasuries, and friendly neighbours hold border fairs that mend old grievances.
import { getRegionalPopulations } from "./regional-population";
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/** Years without any war after which the world celebrates a long peace, and the cash each nation gains. */
export const LONG_PEACE_YEARS = 5;
export const LONG_PEACE_CASH = 30;

/** Share by which every district's population grows in the baby boom of a long peace. */
export const BABY_BOOM_GROWTH = 0.03;

/** Opinion needed for a border fair, its yearly chance (percent), and the grievance it removes. */
export const FAIR_OPINION = 45;
export const FAIR_PERCENT = 6;
export const FAIR_GRIEVANCE_RELIEF = 6;

/**
 * Once a year counts peaceful years, rewards a long peace once, and lets friendly neighbours hold border fairs.
 *
 * @param world World to update.
 */
export function updatePeaceDividends(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state = world.peaceDividends ??= { lastYear: year - 1, peaceYears: 0 };
  if (state.lastYear === year) return;
  state.lastYear = year;
  state.peaceYears = world.wars.length === 0 ? state.peaceYears + 1 : 0;
  if (state.peaceYears === LONG_PEACE_YEARS) {
    for (const nation of world.nations) if (isNationActive(nation) && nation.treasury) nation.treasury.balance += LONG_PEACE_CASH;
    // The quiet years also fill the cradles.
    for (const population of getRegionalPopulations(world).values()) population.size *= 1 + BABY_BOOM_GROWTH;
    world.populationRevision = (world.populationRevision ?? 0) + 1;
    recordSimulationEvent(world, { category: "politics", nationIds: [],
      message: `Long peace: ${LONG_PEACE_YEARS} years without war fill the treasuries of the world.` });
  }
  const seed = world.worldSeed ?? 0;
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const first = world.nations.find((nation) => nation.id === a), second = world.nations.find((nation) => nation.id === b);
    if (!first || !second || !isNationActive(first) || !isNationActive(second)) continue;
    if (world.wars.some((war) => (war.nationAId === a && war.nationBId === b) || (war.nationAId === b && war.nationBId === a))) continue;
    const relation = getRelation(world, a, b);
    if (relation.opinion < FAIR_OPINION || relation.grievance <= 0 || relation.tension >= 40) continue;
    if (identityHash(`${seed}:fair:${a}|${b}:${year}`) % 100 >= FAIR_PERCENT) continue;
    relation.grievance = Math.max(0, relation.grievance - FAIR_GRIEVANCE_RELIEF);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [a, b],
      message: `Border fair: merchants of ${getNationName(world, a)} and ${getNationName(world, b)} feast together and old grievances ease.` });
  }
}
