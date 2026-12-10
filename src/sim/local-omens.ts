// Local omens: now and then a nation sees a sign in the sky or the fields, and its people take heart or lose it.
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Yearly chance (percent) that a nation sees an omen, and the unrest pressure a good or bad sign moves. */
export const OMEN_PERCENT = 4;
export const OMEN_UNREST = 4;

/** Signs the people read as good or bad. */
export const GOOD_OMENS = ["a white stag walks into the capital", "a double rainbow crowns the harbour", "the winter swans return early"] as const;
export const BAD_OMENS = ["the dawn turns blood red", "the wells run dry for a night", "crows gather over the palace"] as const;

/**
 * Once a year lets some nations see an omen that lifts or darkens their mood.
 *
 * @param world World to update.
 */
export function updateLocalOmens(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.localOmenYear === year) return;
  world.localOmenYear = year;
  const seed = world.worldSeed ?? 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || identityHash(`${seed}:local-omen:${nation.id}:${year}`) % 100 >= OMEN_PERCENT) continue;
    const roll = identityHash(`${seed}:local-omen-kind:${nation.id}:${year}`);
    const isGood = roll % 2 === 0;
    const signs = isGood ? GOOD_OMENS : BAD_OMENS;
    const sign = signs[Math.floor(roll / 2) % signs.length]!;
    const unrest = getDomesticUnrest(world, nation.id);
    unrest.pressure = Math.max(0, Math.min(100, unrest.pressure + (isGood ? -OMEN_UNREST : OMEN_UNREST)));
    world.localOmenCount = (world.localOmenCount ?? 0) + 1;
    recordEventMark(world, { kind: isGood ? "freecity" : "famine", fromId: nation.capitalMesoId });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `${isGood ? "Good omen" : "Bad omen"} in ${getNationName(world, nation.id)}: ${sign}.` });
  }
}
