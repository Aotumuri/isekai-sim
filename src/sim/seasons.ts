// Names the season of the in-world year, which tints the map and labels the top bar.
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";

/** The four seasons, in calendar order from the start of the year. */
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;

/** One season key. */
export type Season = (typeof SEASONS)[number];

/**
 * Returns the season of a moment in the in-world year; each season lasts a quarter of the year.
 *
 * @param fastTick Fast tick of the moment.
 * @returns The season.
 */
export function getSeason(fastTick: number): Season {
  const dayOfYear = fastTicksToDays(fastTick) % DAYS_PER_YEAR;
  return SEASONS[Math.min(3, Math.floor(dayOfYear / (DAYS_PER_YEAR / 4)))]!;
}
