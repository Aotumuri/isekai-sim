// Describes frontier lands, colonies and pirate havens for the map hover tooltip.
import { tr } from "../app/i18n";
import { findColonyAt } from "../sim/colonies";
import { findFrontierLand } from "../sim/frontier";
import { getPirateHavens } from "../sim/piracy";
import { getNationName } from "../sim/nation-identity";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";

/**
 * Lists the tooltip lines for a district that is, or was, frontier land.
 *
 * @param world World to read.
 * @param districtId District under the cursor.
 * @returns Localized lines; empty for ordinary districts.
 */
export function formatFrontierLines(world: WorldState, districtId: MesoRegionId): string[] {
  const land = findFrontierLand(world, districtId);
  if (!land) return [];
  const lines: string[] = [];
  const colony = findColonyAt(world, districtId);
  if (colony) lines.push(tr("frColonyHere", land.name, getNationName(world, colony.ownerId, "short"), colony.level));
  else if (!land.settledBy) {
    lines.push(tr("frWild", land.name));
    lines.push(land.discoveredBy.length ? tr("frWildKnown", land.discoveredBy.length, Math.round(land.nativeStrength * 100), land.richness) : tr("frWildUnknown"));
  }
  for (const haven of getPirateHavens(world)) if (haven.landId === land.id) lines.push(tr("frHavenHere", haven.crew, haven.strength.toFixed(1)));
  return lines;
}
