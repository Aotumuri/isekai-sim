// Runs the exploration, colonization and naval systems once per slow tick, in dependency order.
import { updateColonies, updateColonization } from "./colonies";
import { updateExploration } from "./exploration";
import { updateNavalSupremacy } from "./naval-power";
import { updatePiracy } from "./piracy";
import type { WorldState } from "./world-state";

/**
 * Advances every frontier and naval system by one slow tick.
 *
 * @param world World to update.
 */
export function updateFrontierWorld(world: WorldState): void {
  updateNavalSupremacy(world);
  if (world.settings?.colonizationEnabled !== true) return;
  updateExploration(world);
  updateColonization(world);
  updateColonies(world);
  updatePiracy(world);
}
