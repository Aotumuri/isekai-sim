// Runs the exploration, colonization and naval systems once per slow tick, in dependency order.
import { updateColonies, updateColonization } from "./colonies";
import { updateExploration } from "./exploration";
import { updateNavalSupremacy } from "./naval-power";
import { updateNavalPrograms } from "./naval-program";
import { updatePiracy } from "./piracy";
import { updateFleetActions } from "./sea-battles";
import type { WorldState } from "./world-state";

/**
 * Advances every frontier and naval system by one slow tick.
 *
 * @param world World to update.
 */
export function updateFrontierWorld(world: WorldState): void {
  updateNavalSupremacy(world);
  if (world.settings?.colonizationEnabled !== true) return;
  updateNavalPrograms(world);
  updateFleetActions(world);
  updateExploration(world);
  updateColonization(world);
  updateColonies(world);
  updatePiracy(world);
}
