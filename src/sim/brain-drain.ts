// Brain drain: scholars and artists flee a nation in turmoil for a stable, friendly neighbour, taking their prestige and their quiet influence with them.
import { getRelation } from "./diplomacy";
import { getDomesticUnrest } from "./domestic-unrest";
import { getGreatPeople, GREAT_PERSON_NAMES, MAX_LIVING_PER_NATION } from "./great-people";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Unrest above which a nation starts losing its minds, and below which a refuge must stay. */
export const EXODUS_UNREST = 65;
export const REFUGE_MAX_UNREST = 40;

/** Opinion of the origin toward the refuge for the journey to be thought safe. */
export const REFUGE_MIN_OPINION = 0;

/** Yearly chance (percent) that one scholar or artist leaves an eligible nation. */
export const EXODUS_PERCENT = 25;

/**
 * Once a year lets one scholar or artist leave each nation in turmoil for a calm, friendly nation.
 *
 * @param world World to update.
 */
export function updateBrainDrain(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.brainDrainYear === year) return;
  world.brainDrainYear = year;
  const people = getGreatPeople(world), seed = world.worldSeed ?? 0;
  for (const origin of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(origin) || getDomesticUnrest(world, origin.id).pressure < EXODUS_UNREST) continue;
    const minds = people.list.filter((person) => person.nationId === origin.id && person.diesYear > year && (person.kind === "scholar" || person.kind === "artist"));
    if (!minds.length || identityHash(`${seed}:exodus:${origin.id}:${year}`) % 100 >= EXODUS_PERCENT) continue;
    const refuge = world.nations.filter((nation) => nation.id !== origin.id && isNationActive(nation) && getDomesticUnrest(world, nation.id).pressure <= REFUGE_MAX_UNREST &&
      getRelation(world, origin.id, nation.id).opinion >= REFUGE_MIN_OPINION && !world.wars.some((war) => (war.nationAId === origin.id && war.nationBId === nation.id) || (war.nationAId === nation.id && war.nationBId === origin.id)) &&
      people.list.filter((person) => person.nationId === nation.id && person.diesYear > year).length < MAX_LIVING_PER_NATION)
      .sort((a, b) => (b.treasury?.balance ?? 0) - (a.treasury?.balance ?? 0) || a.id.localeCompare(b.id))[0];
    if (!refuge) continue;
    const mind = minds[identityHash(`${seed}:exodus-pick:${origin.id}:${year}`) % minds.length]!;
    mind.nationId = refuge.id;
    world.brainDrainCount = (world.brainDrainCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "research", nationIds: [origin.id, refuge.id],
      message: `Brain drain: the ${GREAT_PERSON_NAMES[mind.kind]} ${mind.name} leaves turbulent ${getNationName(world, origin.id)} for ${getNationName(world, refuge.id)}.` });
  }
}
