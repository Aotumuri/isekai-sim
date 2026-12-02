// Lets colonial and sea-trading nations pay for warships out of the treasury, so that fleets exist to escort, hunt pirates and fight.
import { getColonies } from "./colonies";
import { createCombatShip } from "./create-units";
import { getNationPorts } from "./exploration";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { getNavalPower } from "./naval-power";
import { registerNewCombatShipsAsReserve } from "./naval-strategy";
import { spendTreasury } from "./treasury";
import { createUnitId } from "./unit";
import type { WorldState } from "./world-state";

/** Treasury a warship costs and the balance a nation keeps in reserve. */
export const WARSHIP_COST = 8;
export const WARSHIP_RESERVE = 6;

/** Fuel stock a nation needs before commissioning a ship: a base plus an amount per ship already afloat. */
export const FUEL_STOCK_BASE = 20;
export const FUEL_STOCK_PER_SHIP = 10;

/** Ship equivalents of fleet each colony or pirate haven asks for, and the cap. */
export const FLEET_PER_COLONY = 0.8;
export const FLEET_PER_HAVEN = 0.5;
export const FLEET_TARGET_CAP = 8;

/**
 * Computes how large a fleet a nation wants.
 *
 * @param world World to read.
 * @param nationId Nation to evaluate.
 * @returns Target fleet in ship equivalents.
 */
export function getFleetTarget(world: WorldState, nationId: string): number {
  const colonies = getColonies(world).filter((colony) => colony.ownerId === nationId).length;
  const havens = world.piracy?.havens.size ?? 0;
  const expeditions = world.frontier?.expeditions.filter((trip) => trip.nationId === nationId).length ?? 0;
  return Math.min(FLEET_TARGET_CAP, (colonies ? 1 : expeditions ? 0.5 : 0) + colonies * FLEET_PER_COLONY + (colonies ? havens * FLEET_PER_HAVEN : 0));
}

/**
 * Once a year, each nation short of its target fleet may commission one warship at a home port.
 *
 * @param world World to update.
 */
export function updateNavalPrograms(world: WorldState): void {
  if (!world.frontier || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = Math.floor(world.time.fastTick / 365);
  if (world.frontier.lastProgramYear === year) return;
  world.frontier.lastProgramYear = year;
  for (const nation of world.nations) {
    if (!isNationActive(nation) || !nation.treasury || nation.treasury.balance < WARSHIP_COST + WARSHIP_RESERVE) continue;
    if (getNavalPower(world, nation.id) >= getFleetTarget(world, nation.id)) continue;
    // Warships burn fuel every slow tick; a nation without a stock to feed them would only moor them.
    const fleet = world.units.filter((unit) => unit.nationId === nation.id && unit.type === "CombatShip").length;
    if (nation.resources.fuel < FUEL_STOCK_BASE + FUEL_STOCK_PER_SHIP * fleet) continue;
    const ports = getNationPorts(world, nation.id);
    if (!ports.length || !spendTreasury(nation.treasury, "military", WARSHIP_COST)) continue;
    const port = ports[identityHash(`${world.worldSeed ?? 0}:${nation.id}:warship:${year}`) % ports.length]!;
    const ship = createCombatShip(createUnitId(world.unitIdCounter++), nation.id, port);
    world.units.push(ship);
    registerNewCombatShipsAsReserve(world, [ship]);
  }
}
