// Grand Games: every few decades a wealthy peaceful nation hosts a festival that gathers friendly neighbours, warming their ties.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Years between Grand Games, and the year offset within each cycle in which they take place. */
export const GAMES_INTERVAL_YEARS = 20;
export const GAMES_YEAR_OFFSET = 10;

/** Opinion a guest needs toward the host to attend, and the most guests a Games gathers. */
export const GAMES_MIN_OPINION = 15;
export const MAX_GAMES_GUESTS = 4;

/** Opinion and grievance changes between host and each guest, and the cash the host earns per guest. */
export const GAMES_OPINION = 5;
export const GAMES_GRIEVANCE_RELIEF = 4;
export const GAMES_HOST_CASH = 6;

/**
 * Hosts the Grand Games in the years they fall due.
 *
 * @param world World to update.
 */
export function updateGrandGames(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (year < GAMES_INTERVAL_YEARS || year % GAMES_INTERVAL_YEARS !== GAMES_YEAR_OFFSET || world.gamesYear === year) return;
  world.gamesYear = year;
  const atWar = (id: string) => world.wars.some((war) => war.nationAId === id || war.nationBId === id);
  // The richest nation not at war hosts.
  const host = world.nations.filter((nation) => isNationActive(nation) && !atWar(nation.id))
    .sort((a, b) => (b.treasury?.balance ?? 0) - (a.treasury?.balance ?? 0) || a.id.localeCompare(b.id))[0];
  if (!host) return;
  const guests = world.nations.filter((nation) => nation.id !== host.id && isNationActive(nation) && !atWar(nation.id) &&
    getRelation(world, host.id, nation.id).opinion >= GAMES_MIN_OPINION)
    .sort((a, b) => getRelation(world, host.id, b.id).opinion - getRelation(world, host.id, a.id).opinion || a.id.localeCompare(b.id))
    .slice(0, MAX_GAMES_GUESTS);
  if (!guests.length) return;
  for (const guest of guests) {
    const relation = getRelation(world, host.id, guest.id);
    relation.opinion = Math.min(100, relation.opinion + GAMES_OPINION);
    relation.grievance = Math.max(0, relation.grievance - GAMES_GRIEVANCE_RELIEF);
    if (host.treasury) host.treasury.balance += GAMES_HOST_CASH;
    recordEventMark(world, { kind: "treaty", fromId: guest.capitalMesoId, toId: host.capitalMesoId });
  }
  world.gamesCount = (world.gamesCount ?? 0) + 1;
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [host.id, ...guests.map((guest) => guest.id)],
    message: `Grand Games: ${getNationName(world, host.id)} hosts a festival for ${guests.map((guest) => getNationName(world, guest.id)).join(", ")}.` });
}
