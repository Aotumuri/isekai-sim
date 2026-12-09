// Keeps a short timeline of the interventions a god has made, alongside their chronicle entries.
import { recordSimulationEvent, type SimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** One recorded intervention. */
export interface DivineLogEntry {
  tick: number;
  message: string;
  nationIds: string[];
}

/** Most interventions kept in the timeline. */
export const DIVINE_LOG_LIMIT = 40;

/**
 * Records an intervention in the chronicle and the intervention timeline.
 *
 * @param world World to update.
 * @param event Event to publish; it is also appended to the timeline.
 */
export function recordDivineEvent(world: WorldState, event: Omit<SimulationEvent, "tick">): void {
  recordSimulationEvent(world, event);
  const log = world.divineLog ??= [];
  log.push({ tick: world.time.fastTick, message: event.message, nationIds: [...event.nationIds] });
  if (log.length > DIVINE_LOG_LIMIT) log.splice(0, log.length - DIVINE_LOG_LIMIT);
}
