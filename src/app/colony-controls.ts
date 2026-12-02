// Renders a nation's colonies, expeditions, sea power and nearby pirate havens as HTML for the politics drawer.
import { getColonies } from "../sim/colonies";
import { getNavalPower, getNavalSupremacyHolder } from "../sim/naval-power";
import { getPirateHavens } from "../sim/piracy";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";

const esc = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/**
 * Builds the sea power, colony, expedition and pirate sections for a nation.
 *
 * @param world World to read.
 * @param nationId Nation shown in the drawer.
 * @returns HTML, or an empty string when nothing applies.
 */
export function renderColonySections(world: WorldState, nationId: NationId): string {
  if (!world.frontier && !world.navalSupremacy) return "";
  const parts: string[] = [];
  const power = getNavalPower(world, nationId);
  if (power > 0) parts.push(`<p><strong>${tr("frSeaPower")}</strong> · ${tr("frSeaPowerLine", power.toFixed(1))}${getNavalSupremacyHolder(world) === nationId ? ` · ${tr("frRulesWaves")}` : ""}</p>`);
  const colonies = getColonies(world, nationId);
  if (colonies.length) parts.push(`<h2>${tr("frColonies")}</h2><ul>${colonies.map((colony) =>
    `<li>${esc(colony.name)} · ${tr("frColonyLine", colony.level, Math.round(colony.loyalty), Math.round(colony.autonomy), colony.lastIncome.toFixed(1))}</li>`).join("")}</ul>`);
  const trips = world.frontier?.expeditions.filter((trip) => trip.nationId === nationId) ?? [];
  if (trips.length) parts.push(`<h2>${tr("frExpeditions")}</h2><ul>${trips.map((trip) => {
    const share = Math.round(100 * Math.min(1, (world.time.fastTick - trip.launchedTick) / Math.max(1, trip.arrivalTick - trip.launchedTick)));
    return `<li>${tr("frExpeditionLine", esc(world.frontier!.lands.get(trip.landId)?.name ?? "?"), share)}</li>`;
  }).join("")}</ul>`);
  const havens = getPirateHavens(world);
  if (havens.length) parts.push(`<h2>${tr("frPirates")}</h2><ul>${havens.map((haven) =>
    `<li>${tr("frPirateLine", esc(haven.crew), esc(world.frontier?.lands.get(haven.landId)?.name ?? "?"), haven.strength.toFixed(1), haven.raids)}</li>`).join("")}</ul>`);
  return parts.join("");
}
