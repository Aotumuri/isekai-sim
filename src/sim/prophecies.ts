// Lets seers foretell a nation's rise or ruin; years later the prophecy is judged by what actually happened.
import { identityHash } from "./nation-identity";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** What a prophecy foretells. */
export type ProphecyKind = "rise" | "ruin";

/** One prophecy awaiting its judgment. */
export interface Prophecy {
  nationId: NationId;
  kind: ProphecyKind;
  /** In-world year the prophecy was spoken and the year it is judged. */
  year: number;
  judgeYear: number;
  /** Regions the nation held when it was spoken. */
  landThen: number;
  capitalFallsThen: number;
}

/** Yearly chance (percent) a seer speaks, most prophecies alive at once and years until judgment. */
export const PROPHECY_PERCENT = 8;
export const MAX_PROPHECIES = 3;
export const PROPHECY_YEARS = 8;

/** Share of its land a nation must have gained (rise) or lost (ruin) for the prophecy to come true. */
export const PROPHECY_LAND_SWING = 0.25;

function judge(world: WorldState, prophecy: Prophecy): boolean {
  const nation = world.nations.find((item) => item.id === prophecy.nationId);
  const land = nation && isNationActive(nation) ? nation.macroRegionIds.length : 0;
  if (prophecy.kind === "rise") return land >= prophecy.landThen * (1 + PROPHECY_LAND_SWING);
  return land <= prophecy.landThen * (1 - PROPHECY_LAND_SWING) || (nation?.capitalFallCount ?? 0) > prophecy.capitalFallsThen;
}

/**
 * Once a year judges due prophecies and sometimes lets seers speak a new one.
 *
 * @param world World to update.
 */
export function updateProphecies(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state = world.prophecies ??= { list: [], lastYear: year };
  if (state.lastYear === year) return;
  state.lastYear = year;
  const seed = world.worldSeed ?? 0;
  for (const prophecy of [...state.list]) {
    if (year < prophecy.judgeYear) continue;
    state.list.splice(state.list.indexOf(prophecy), 1);
    const kept = judge(world, prophecy);
    recordSimulationEvent(world, { category: "politics", nationIds: [prophecy.nationId],
      message: kept ? `Prophecy fulfilled in ${prophecy.nationId}: the seers' words of ${prophecy.kind} came true after ${year - prophecy.year} years.`
        : `Prophecy broken in ${prophecy.nationId}: the seers' words of ${prophecy.kind} came to nothing after ${year - prophecy.year} years.` });
  }
  if (state.list.length >= MAX_PROPHECIES || identityHash(`${seed}:prophecy:${year}`) % 100 >= PROPHECY_PERCENT) return;
  const candidates = world.nations.filter((nation) => isNationActive(nation) && !state.list.some((item) => item.nationId === nation.id));
  const nation = candidates[identityHash(`${seed}:prophecy-nation:${year}`) % Math.max(1, candidates.length)];
  if (!nation) return;
  const kind: ProphecyKind = identityHash(`${seed}:prophecy-kind:${year}`) % 2 === 0 ? "rise" : "ruin";
  state.list.push({ nationId: nation.id, kind, year, judgeYear: year + PROPHECY_YEARS, landThen: nation.macroRegionIds.length, capitalFallsThen: nation.capitalFallCount });
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: kind === "rise" ? `Prophecy in ${nation.id}: seers foretell a rise to greatness within ${PROPHECY_YEARS} years.`
      : `Prophecy in ${nation.id}: seers foretell ruin within ${PROPHECY_YEARS} years.` });
}
