// Keeps a standing sealift (transports plus escorts) for nations whose enemies or rivals lie across the sea.
import { createCombatShip, createTransportShip } from "./create-units";
import { getNationPorts } from "./exploration";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { registerNewCombatShipsAsReserve } from "./naval-strategy";
import { WARSHIP_COST, WARSHIP_RESERVE } from "./naval-program";
import { spendTreasury } from "./treasury";
import { createUnitId } from "./unit";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";
import type { NationId } from "../worldgen/nation";

/** Slow ticks between sealift reviews. */
export const SEALIFT_REVIEW_SLOW_TICKS = 3;
/** Treasury a transport ship costs. */
export const TRANSPORT_COST = 5;
/** Land units one standing transport is kept for. */
export const LAND_UNITS_PER_STANDING_TRANSPORT = 25;
/** Smallest and largest standing transport pool. */
export const STANDING_TRANSPORTS_MIN = 2;
export const STANDING_TRANSPORTS_MAX = 8;
/** Tension with an overseas nation at which a peacetime sealift is kept ready. */
export const SEALIFT_RIVAL_TENSION = 50;

/**
 * Commissions at most one transport or escort per review for each nation that needs a sealift and lacks one.
 *
 * @param world World to update.
 * @returns Number of ships commissioned.
 */
export function updateSealiftPrograms(world: WorldState): number {
  if (world.time.slowTick % SEALIFT_REVIEW_SLOW_TICKS !== 0) return 0;
  const overseas = findOverseasOpponents(world);
  let built = 0;
  for (const nation of world.nations) {
    if (!isNationActive(nation) || !overseas.has(nation.id)) continue;
    const ports = getNationPorts(world, nation.id);
    if (!ports.length) continue;
    const own = world.units.filter((unit) => unit.nationId === nation.id);
    const landUnits = own.filter((unit) => unit.domain === "land").length;
    const transports = own.filter((unit) => unit.type === "TransportShip").length;
    const escorts = own.filter((unit) => unit.type === "CombatShip").length;
    const target = getStandingTransportTarget(landUnits);
    const port = ports[identityHash(`${world.worldSeed ?? 0}:${nation.id}:sealift:${world.time.slowTick}`) % ports.length]!;
    if (transports < target && spendTreasury(nation.treasury, "military", TRANSPORT_COST)) {
      world.units.push(createTransportShip(createUnitId(world.unitIdCounter++), nation.id, port));
      built++;
    } else if (escorts < Math.ceil(target / 2) && (nation.treasury?.balance ?? 0) >= WARSHIP_COST + WARSHIP_RESERVE &&
      spendTreasury(nation.treasury, "military", WARSHIP_COST)) {
      const ship = createCombatShip(createUnitId(world.unitIdCounter++), nation.id, port);
      world.units.push(ship);
      registerNewCombatShipsAsReserve(world, [ship]);
      built++;
    }
  }
  return built;
}

/**
 * Size of the transport pool a nation keeps for a given army.
 *
 * @param landUnits Land units the nation fields.
 */
export function getStandingTransportTarget(landUnits: number): number {
  return Math.max(STANDING_TRANSPORTS_MIN, Math.min(STANDING_TRANSPORTS_MAX, Math.ceil(landUnits / LAND_UNITS_PER_STANDING_TRANSPORT)));
}

/** Nations at war with, or tense with, a nation that has ports and shares no land border with them. */
function findOverseasOpponents(world: WorldState): Set<NationId> {
  const adjacent = new Set(getAdjacentNationPairs(world).map(([a, b]) => pairKey(a, b)));
  const hasPorts = new Map<NationId, boolean>();
  const portsOf = (id: NationId) => hasPorts.get(id) ?? (hasPorts.set(id, getNationPorts(world, id).length > 0), hasPorts.get(id)!);
  const result = new Set<NationId>();
  const consider = (a: NationId, b: NationId) => {
    if (adjacent.has(pairKey(a, b))) return;
    if (portsOf(b)) result.add(a);
    if (portsOf(a)) result.add(b);
  };
  for (const war of world.wars) if (!war.isTest) consider(war.nationAId, war.nationBId);
  for (const relation of world.diplomacy?.relations.values() ?? []) {
    if (relation.crisis || relation.tension >= SEALIFT_RIVAL_TENSION) consider(relation.nationAId, relation.nationBId);
  }
  return result;
}

/** Orders a pair of nation ids into one key. */
function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
