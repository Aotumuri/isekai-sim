// Stone bridges: a prosperous nation spans a district beside a river with a bridge, which earns its owner a little toll every year.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Treasury needed, cost paid, yearly chance (percent) of building, most bridges per nation and the toll each earns per year. */
export const BRIDGE_MIN_BALANCE = 150;
export const BRIDGE_COST = 60;
export const BRIDGE_PERCENT = 8;
export const MAX_BRIDGES_PER_NATION = 3;
export const BRIDGE_TOLL = 2;

/**
 * Once a year collects tolls from standing bridges and lets rich nations span new district beside a rivers.
 *
 * @param world World to update.
 */
export function updateStoneBridges(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.bridgeYear === year) return;
  world.bridgeYear = year;
  const bridges = world.bridges ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  for (const id of [...bridges]) {
    const owner = world.nations.find((nation) => nation.id === owners.get(id));
    if (!owner) { bridges.splice(bridges.indexOf(id), 1); continue; }
    if (owner.treasury && isNationActive(owner)) owner.treasury.balance += BRIDGE_TOLL;
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || !nation.treasury || nation.treasury.balance < BRIDGE_MIN_BALANCE) continue;
    if (identityHash(`${seed}:bridge:${nation.id}:${year}`) % 100 >= BRIDGE_PERCENT) continue;
    const mine = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
    if (mine.filter((id) => bridges.includes(id)).length >= MAX_BRIDGES_PER_NATION) continue;
    const sites = mine.filter((id) => regions.get(id)?.type === "land" && regions.get(id)?.neighbors.some((next) => next.hasRiver) && !bridges.includes(id)).sort();
    if (!sites.length) continue;
    const id = sites[identityHash(`${seed}:bridge-site:${nation.id}:${year}`) % sites.length]!;
    nation.treasury.balance -= BRIDGE_COST;
    bridges.push(id);
    world.bridgeCount = (world.bridgeCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "trade", nationIds: [nation.id],
      message: `Bridge: ${getNationName(world, nation.id)} spans the river at ${createPlaceName(world, id)}.` });
  }
}
