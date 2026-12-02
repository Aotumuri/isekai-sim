// Records the scholars, artists, generals and prophets whose fame lifts a nation's prestige and eases its unrest.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { drawRulerName } from "./rulers";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Callings a great person can follow. */
export const GREAT_PERSON_KINDS = ["scholar", "artist", "general", "prophet"] as const;

/** One calling key. */
export type GreatPersonKind = (typeof GREAT_PERSON_KINDS)[number];

/** A famous person of a nation. */
export interface GreatPerson {
  id: string;
  name: string;
  kind: GreatPersonKind;
  nationId: NationId;
  birthYear: number;
  /** In-world year the person dies and their prestige ends. */
  diesYear: number;
  /** Religion a prophet or reformer founded. */
  religionId?: string;
}

/** Great people of the world. */
export interface GreatPeopleState {
  list: GreatPerson[];
  nextNumber: number;
  lastYear: number;
}

/** Years of fame a great person enjoys is MIN + a draw below SPAN. */
export const FAME_MIN_YEARS = 20;
export const FAME_SPAN_YEARS = 25;

/** Most great people a nation can hold at once. */
export const MAX_LIVING_PER_NATION = 5;

/** Prestige each calling adds to its nation while the person lives. */
export const PRESTIGE_BY_KIND: Readonly<Record<GreatPersonKind, number>> = { scholar: 4, artist: 4, general: 3, prophet: 5 };

/** Unrest pressure a living scholar or artist removes from their nation each year. */
export const CONTENTMENT_RELIEF = 2;

/** English display text of each calling. */
export const GREAT_PERSON_NAMES: Readonly<Record<GreatPersonKind, string>> = { scholar: "scholar", artist: "artist", general: "general", prophet: "prophet" };

/**
 * Returns the great-people record, creating it when absent.
 *
 * @param world World to read.
 * @returns The mutable record.
 */
export function getGreatPeople(world: WorldState): GreatPeopleState {
  return world.greatPeople ??= { list: [], nextNumber: 0, lastYear: -1 };
}

/**
 * Lists the great people of a nation who are still alive.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns The living great people, oldest first.
 */
export function getLivingGreatPeople(world: WorldState, nationId: NationId): GreatPerson[] {
  const year = getWeatherYear(world);
  return getGreatPeople(world).list.filter((person) => person.nationId === nationId && person.diesYear > year);
}

/**
 * Adds a great person who has just risen, without announcing them.
 *
 * @param world World to update.
 * @param person Everything but the id.
 * @returns The stored person.
 */
export function addGreatPerson(world: WorldState, person: Omit<GreatPerson, "id">): GreatPerson {
  const state = getGreatPeople(world);
  const stored = { ...person, id: `person-${state.nextNumber++}` };
  state.list.push(stored);
  return stored;
}

/**
 * Totals the prestige of a nation's living great people.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns The prestige bonus.
 */
export function getFamePrestige(world: WorldState, nationId: NationId): number {
  return getLivingGreatPeople(world, nationId).reduce((sum, person) => sum + PRESTIGE_BY_KIND[person.kind], 0);
}

function fameChance(world: WorldState, nationId: NationId, districts: number): number {
  const nation = world.nations.find((candidate) => candidate.id === nationId)!;
  // Large, building, learned nations produce more famous people.
  const research = Object.values(world.research?.byNationId.get(nationId)?.levels ?? {}).reduce((sum, level) => sum + level, 0);
  return Math.min(60, 8 + districts * 1.5 + (nation.wonders?.length ?? 0) * 8 + research * 0.4);
}

/**
 * Lets great people rise and die once per in-world year.
 *
 * @param world World to update.
 */
export function updateGreatPeople(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world), state = getGreatPeople(world);
  if (state.lastYear === year) return;
  state.lastYear = year;
  const seed = world.worldSeed ?? 0;
  const owners = getOwnerByMesoId(world);
  const districtCounts = new Map<NationId, MesoRegionId[]>();
  for (const [id, owner] of owners) districtCounts.set(owner, [...(districtCounts.get(owner) ?? []), id]);
  for (const person of [...state.list]) {
    if (person.diesYear > year) continue;
    state.list.splice(state.list.indexOf(person), 1);
    if (person.kind !== "prophet") recordSimulationEvent(world, { category: "politics", nationIds: [person.nationId],
      message: `Great person died in ${person.nationId}: the ${GREAT_PERSON_NAMES[person.kind]} ${person.name} dies after ${year - person.birthYear} years of fame.` });
  }
  for (const nation of world.nations) {
    if (!isNationActive(nation)) continue;
    const living = state.list.filter((person) => person.nationId === nation.id);
    // Contented courts are calmer.
    const calm = living.filter((person) => person.kind === "scholar" || person.kind === "artist").length;
    if (calm) { const unrest = getDomesticUnrest(world, nation.id); unrest.pressure = Math.max(0, unrest.pressure - CONTENTMENT_RELIEF * Math.min(2, calm)); }
    if (living.length >= MAX_LIVING_PER_NATION) continue;
    const districts = districtCounts.get(nation.id)?.length ?? 0;
    if (identityHash(`${seed}:fame:${year}:${nation.id}`) % 1000 >= fameChance(world, nation.id, districts)) continue;
    const roll = identityHash(`${seed}:fame-kind:${year}:${nation.id}`) % 100;
    const atWar = world.wars.some((war) => !war.isTest && (war.aggressorId === nation.id || war.defenderId === nation.id));
    const kind: GreatPersonKind = roll < 40 ? "scholar" : roll < 75 ? "artist" : atWar ? "general" : "scholar";
    const person = addGreatPerson(world, { name: drawRulerName(world, `${nation.id}:great`, state.nextNumber), kind, nationId: nation.id, birthYear: year,
      diesYear: year + FAME_MIN_YEARS + identityHash(`${seed}:fame-span:${nation.id}:${state.nextNumber}`) % FAME_SPAN_YEARS });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Great person rises in ${nation.id}: the ${GREAT_PERSON_NAMES[kind]} ${person.name} wins lasting fame.` });
  }
}
