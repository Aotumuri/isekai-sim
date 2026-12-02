// Chooses a simulation speed that slows down for news and speeds through quiet periods.

/** Speed index used right after a headline, matching the normal 1x speed. */
export const AUTO_PACE_NEWS_INDEX = 2;
/** Fastest speed index auto-pace may reach on its own. */
export const AUTO_PACE_MAX_INDEX = 6;
/** Quiet fast ticks required before auto-pace raises the speed by one step. */
export const AUTO_PACE_QUIET_STEP_TICKS = 120;

/** Inputs for one auto-pace decision. */
export interface AutoPaceInput {
  currentIndex: number;
  /** True when a new headline arrived since the previous decision. */
  hasNewHeadline: boolean;
  /** Fast ticks elapsed since the last headline or the last speed increase, whichever is later. */
  quietTicks: number;
}

/**
 * Decides the next speed index.
 *
 * @param input Current speed and how long the world has been quiet.
 * @returns The speed index to use; equals the current one when nothing changes.
 */
export function chooseAutoPaceIndex(input: AutoPaceInput): number {
  if (input.hasNewHeadline) return AUTO_PACE_NEWS_INDEX;
  if (input.quietTicks >= AUTO_PACE_QUIET_STEP_TICKS && input.currentIndex < AUTO_PACE_MAX_INDEX) return input.currentIndex + 1;
  return input.currentIndex;
}
