// Names great fleet actions: when a naval battle ends after heavy losses, the sea and the sides are written into the chronicle.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { BattleState } from "./battles";
import { identityHash } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
import { getNavalPower } from "./naval-power";
import { getMesoById } from "./world-cache";
import { addWarContribution } from "./war-state";
import type { UnitState } from "./unit";
import type { WorldState } from "./world-state";

/** Manpower lost by both fleets that makes a battle decisive. */
export const DECISIVE_LOSS = 500;

/** Days before the same two nations can fight another named sea battle. */
export const SEA_BATTLE_COOLDOWN_DAYS = 180;

/** Manpower a warship carries, so losses read as ships. */
export const MANPOWER_PER_SHIP = 500;

const SEA_FIRST = ["Gale", "Ember", "Mist", "Iron", "Silver", "Storm", "Amber", "Raven", "Glass", "Thunder"];

/** Days a battle marker stays on the map, and how many are kept. */
export const SEA_BATTLE_MARKER_DAYS = 120;
const SEA_BATTLE_MARKER_LIMIT = 12;

function markSeaBattle(world: WorldState, seaId: MesoRegionId, winnerId: NationId): void {
  if (!world.frontier) return;
  const list = world.frontier.seaBattles ??= [];
  list.push({ seaId, tick: world.time.fastTick, winnerId });
  if (list.length > SEA_BATTLE_MARKER_LIMIT) list.splice(0, list.length - SEA_BATTLE_MARKER_LIMIT);
}

const lastBattleTick = new WeakMap<WorldState, Map<string, number>>();

/**
 * Draws the name of a sea district deterministically.
 *
 * @param world World whose seed drives the draw.
 * @param seaId Sea district.
 * @returns A name such as "Gale Sea".
 */
export function getSeaName(world: WorldState, seaId: MesoRegionId): string {
  return `${SEA_FIRST[identityHash(`${world.worldSeed ?? 0}:sea:${seaId}`) % SEA_FIRST.length]} Sea`;
}

/**
 * Records a finished battle if it was a decisive action between fleets.
 *
 * @param world World to update.
 * @param battle Battle that has just ended.
 */
export function observeSeaBattleEnd(world: WorldState, battle: BattleState): void {
  if (getMesoById(world).get(battle.mesoId)?.type !== "sea") return;
  const lost = battle.attackerManpowerLoss + battle.defenderManpowerLoss;
  if (lost < DECISIVE_LOSS) return;
  const history = lastBattleTick.get(world) ?? new Map<string, number>();
  lastBattleTick.set(world, history);
  const key = [battle.attackerNationId, battle.defenderNationId].sort().join(":");
  if (world.time.fastTick - (history.get(key) ?? -Infinity) < SEA_BATTLE_COOLDOWN_DAYS) return;
  history.set(key, world.time.fastTick);
  const ships = Math.max(1, Math.round(lost / MANPOWER_PER_SHIP));
  // The side that lost fewer men is named first as the victor.
  const ids: NationId[] = battle.attackerManpowerLoss <= battle.defenderManpowerLoss ? [battle.attackerNationId, battle.defenderNationId] : [battle.defenderNationId, battle.attackerNationId];
  markSeaBattle(world, battle.mesoId, ids[0]!);
  recordSimulationEvent(world, { category: "military", nationIds: ids,
    message: `Sea battle in ${ids[0]}: the ${getSeaName(world, battle.mesoId)} fleets of ${ids[0]} and ${ids[1]} clashed; ${ships} ships were lost.` });
}

/** Ship equivalents both fleets of a war need before they seek a decisive action. */
export const FLEET_ACTION_MIN_POWER = 1;

/** Slow ticks between fleet action reviews, and the chance (percent) a war produces one. */
export const FLEET_ACTION_INTERVAL = 9;
export const FLEET_ACTION_PERCENT = 30;

/** Share of its warships the loser and the winner lose in a fleet action. */
export const LOSER_SHIP_SHARE = 0.5;
export const WINNER_SHIP_SHARE = 0.15;

// Warships tied to an invasion are not free to join a fleet action.
function isFreeWarship(world: WorldState, unit: UnitState): boolean {
  return unit.domain === "naval" && unit.type === "CombatShip" && unit.manpower > 0 && unit.cargoUnits.length === 0 &&
    !world.amphibiousOperations.operationByUnitId.has(unit.id) && !world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id);
}

function pickBattleSea(world: WorldState, a: NationId, b: NationId): MesoRegionId | undefined {
  const regions = getMesoById(world);
  const capitals = [a, b].map((id) => regions.get(world.nations.find((nation) => nation.id === id)!.capitalMesoId)?.center);
  if (!capitals[0] || !capitals[1]) return undefined;
  const mid = { x: (capitals[0].x + capitals[1].x) / 2, y: (capitals[0].y + capitals[1].y) / 2 };
  let best: { id: MesoRegionId; distance: number } | undefined;
  for (const region of world.mesoRegions) {
    if (region.type !== "sea") continue;
    const distance = Math.hypot(region.center.x - mid.x, region.center.y - mid.y);
    if (!best || distance < best.distance) best = { id: region.id, distance };
  }
  return best?.id;
}

/**
 * Lets the fleets of warring nations meet in a decisive action: the stronger fleet usually wins, both sides lose ships, and the clash is named after its sea.
 *
 * @param world World to update.
 */
export function updateFleetActions(world: WorldState): void {
  if (!world.wars.length || world.time.slowTick === 0 || world.time.slowTick % FLEET_ACTION_INTERVAL !== 0) return;
  const seed = world.worldSeed ?? 0;
  const sunk = new Set<string>();
  for (const war of world.wars) {
    const a = war.nationAId, b = war.nationBId;
    const powerA = getNavalPower(world, a), powerB = getNavalPower(world, b);
    if (powerA < FLEET_ACTION_MIN_POWER || powerB < FLEET_ACTION_MIN_POWER) continue;
    if (identityHash(`${seed}:${war.id}:fleet-action:${world.time.slowTick}`) % 100 >= FLEET_ACTION_PERCENT) continue;
    const seaId = pickBattleSea(world, a, b);
    if (!seaId) continue;
    // The stronger fleet wins more often than not, but not always.
    const roll = (identityHash(`${seed}:${war.id}:fleet-outcome:${world.time.slowTick}`) % 1000) / 1000;
    const winner = roll < powerA / (powerA + powerB) ? a : b;
    const loser = winner === a ? b : a;
    let lost = 0;
    for (const [side, share] of [[loser, LOSER_SHIP_SHARE], [winner, WINNER_SHIP_SHARE]] as const) {
      const ships = world.units.filter((unit) => unit.nationId === side && isFreeWarship(world, unit)).sort((x, y) => x.manpower * x.org - y.manpower * y.org);
      const count = Math.min(ships.length, Math.max(1, Math.round(ships.length * share)));
      for (const ship of ships.slice(0, count)) sunk.add(ship.id);
      lost += count;
      addWarContribution(world.wars, side === winner ? loser : winner, side, count * MANPOWER_PER_SHIP);
    }
    markSeaBattle(world, seaId, winner);
    recordSimulationEvent(world, { category: "military", nationIds: [winner, loser],
      message: `Sea battle in ${winner}: the ${getSeaName(world, seaId)} fleets of ${winner} and ${loser} clashed; ${lost} ships were lost.` });
  }
  if (sunk.size) world.units = world.units.filter((unit) => !sunk.has(unit.id));
}
