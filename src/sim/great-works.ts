// Lets prosperous, peaceful nations raise a great wonder over several years, announced when begun and finished.
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { FOOD_INTERVAL } from "./food-supply";
import { countWonders, getWeatherYear } from "./harvest-weather";
import { recordSimulationEvent } from "./simulation-settings";
import { getDiplomacyState } from "./diplomacy";
import type { NationRuntime } from "./nation-runtime";
import type { WorldState } from "./world-state";

/** Wonders a nation can raise, in order of preference. */
export const WONDER_KINDS = ["great-library", "grand-canal", "sky-temple", "colossus", "great-wall", "royal-observatory"] as const;

/** One wonder kind. */
export type WonderKind = (typeof WONDER_KINDS)[number];

/** English display name of each wonder. */
export const WONDER_NAMES: Readonly<Record<WonderKind, string>> = {
  "great-library": "Great Library",
  "grand-canal": "Grand Canal",
  "sky-temple": "Sky Temple",
  colossus: "Colossus",
  "great-wall": "Great Wall",
  "royal-observatory": "Royal Observatory",
};

/** A wonder under construction. */
export interface WonderProject {
  kind: WonderKind;
  completeYear: number;
  /** Capital falls the nation had suffered when work began. */
  fallCount: number;
}

/** Treasury cash that must be on hand to begin a wonder, and the amount it costs. */
export const WONDER_MIN_BALANCE = 200;
export const WONDER_COST = 120;

/** Years of construction. */
export const WONDER_YEARS = 3;

/** Share of nation-years (percent) in which a wealthy peaceful nation begins a wonder. */
export const WONDER_START_PERCENT = 20;

function isAtWar(world: WorldState, nation: NationRuntime): boolean {
  return world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id);
}

/** Yearly cash each completed wonder draws from visitors. */
export const WONDER_VISITOR_CASH = 6;

/** Yearly cash each active trade treaty earns at its fairs. */
export const TRADE_FAIR_CASH = 4;

function countTradeTreaties(world: WorldState, nation: NationRuntime): number {
  let count = 0;
  for (const relation of getDiplomacyState(world).relations.values()) {
    if (relation.nationAId !== nation.id && relation.nationBId !== nation.id) continue;
    if (relation.treaties.some((treaty) => treaty.type === "trade" && treaty.expiresAtSlowTick > world.time.slowTick)) count += 1;
  }
  return count;
}

/**
 * Begins and completes great wonders once per in-world year, deterministically from the world seed.
 *
 * @param world World to update.
 */
export function updateGreatWorks(world: WorldState): void {
  if (world.settings?.harvestWeatherEnabled !== true || world.time.slowTick === 0 || world.time.slowTick % FOOD_INTERVAL !== 0) return;
  const year = getWeatherYear(world);
  for (const nation of world.nations) {
    if (!isNationActive(nation) || nation.wonderCheckYear === year) continue;
    nation.wonderCheckYear = year;
    // Visitors to wonders and trade fairs bring a small yearly income.
    if (nation.treasury) nation.treasury.balance += countWonders(nation) * WONDER_VISITOR_CASH + countTradeTreaties(world, nation) * TRADE_FAIR_CASH;
    const project = nation.wonderProject;
    if (project) {
      // A fallen capital ends the project and its funds are lost.
      if (nation.capitalFallCount > project.fallCount) {
        nation.wonderProject = undefined;
        recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
          message: `Wonder abandoned in ${nation.id}: the fall of the capital halts work on the ${WONDER_NAMES[project.kind as WonderKind]}.` });
        continue;
      }
      if (year < project.completeYear || isAtWar(world, nation)) continue;
      (nation.wonders ??= []).push(project.kind);
      nation.wonderProject = undefined;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Wonder completed in ${nation.id}: the ${WONDER_NAMES[project.kind as WonderKind]} stands finished.` });
      continue;
    }
    const treasury = nation.treasury;
    if (!treasury || treasury.balance < WONDER_MIN_BALANCE || isAtWar(world, nation)) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:wonder:${year}`) % 100 >= WONDER_START_PERCENT) continue;
    const kind = WONDER_KINDS.find((candidate) => !nation.wonders?.includes(candidate));
    if (!kind) continue;
    treasury.balance -= WONDER_COST;
    nation.wonderProject = { kind, completeYear: year + WONDER_YEARS, fallCount: nation.capitalFallCount };
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Wonder begun in ${nation.id}: work starts on the ${WONDER_NAMES[kind]}.` });
  }
}
