// Folk heroes: a partisan rising is led by a named hero whom the liberated nation later honours with a statue.
import { createPlaceName } from "./commerce-state";
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A hero of a rising, waiting for a statue. */
export interface FolkHero {
  name: string;
  nationId: NationId;
  districtId: MesoRegionId;
  /** In-world year of the rising. */
  year: number;
}

/** Names a hero may bear. */
export const HERO_NAMES = ["Mara", "Toren", "Ilsa", "Bram", "Kesh", "Odalys", "Varek", "Linnet"] as const;

/** Unrest the owner sheds when its hero is hailed. */
export const HERO_UNREST_RELIEF = 4;

/** Years after the rising before a statue may be raised, the treasury needed and the cash spent. */
export const STATUE_DELAY_YEARS = 15;
export const STATUE_MIN_BALANCE = 100;
export const STATUE_COST = 40;

/** Most heroes waiting for statues at once. */
export const MAX_WAITING_HEROES = 12;

/**
 * Names the hero of a partisan rising and hails them.
 *
 * @param world World to update.
 * @param districtId District that rose.
 * @param ownerId Nation that owns the district.
 * @returns The hero.
 */
export function raiseFolkHero(world: WorldState, districtId: MesoRegionId, ownerId: NationId): FolkHero {
  const year = getWeatherYear(world);
  const name = HERO_NAMES[identityHash(`${world.worldSeed ?? 0}:hero:${districtId}:${year}`) % HERO_NAMES.length]!;
  const hero = { name, nationId: ownerId, districtId, year };
  const list = world.folkHeroes ??= [];
  list.push(hero);
  if (list.length > MAX_WAITING_HEROES) list.shift();
  const unrest = getDomesticUnrest(world, ownerId);
  unrest.pressure = Math.max(0, unrest.pressure - HERO_UNREST_RELIEF);
  recordSimulationEvent(world, { category: "military", nationIds: [ownerId],
    message: `Folk hero: ${name} leads the rising at ${createPlaceName(world, districtId)} and is hailed across ${getNationName(world, ownerId)}.` });
  return hero;
}

/**
 * Once a year lets nations raise statues to heroes of long-past risings.
 *
 * @param world World to update.
 */
export function updateStatues(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.folkHeroes?.length) return;
  const year = getWeatherYear(world);
  if (world.statueYear === year) return;
  world.statueYear = year;
  const owners = getOwnerByMesoId(world), keep: FolkHero[] = [];
  for (const hero of world.folkHeroes) {
    const nation = world.nations.find((item) => item.id === hero.nationId);
    if (!nation || !isNationActive(nation)) continue;
    if (year - hero.year < STATUE_DELAY_YEARS || !nation.treasury || nation.treasury.balance < STATUE_MIN_BALANCE || owners.get(hero.districtId) !== nation.id) { keep.push(hero); continue; }
    nation.treasury.balance -= STATUE_COST;
    world.statueCount = (world.statueCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: hero.districtId });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Statue raised: ${getNationName(world, nation.id)} honours ${hero.name}, hero of ${createPlaceName(world, hero.districtId)}.` });
  }
  world.folkHeroes = keep;
}
