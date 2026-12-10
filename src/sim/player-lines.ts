// Keeps troops stationed on the front lines the possessed nation drew, whether at war or in peacetime.
import type { MesoRegionId } from "../worldgen/meso-region";
import { isAmphibiousOwnedUnit } from "./amphibious";
import { getMilitaryRoutingOwners } from "./military-access";
import { issuePlayerLandOrder } from "./player-land-orders";
import { getPlayerNation, type PlayerLine, type PlayerNation } from "./player-nation";
import { buildWarAdjacency, isAtWar } from "./war-state";
import { getMesoById } from "./world-cache";
import type { WorldState } from "./world-state";

/** Longest line the player may draw. */
export const MAX_LINE_DISTRICTS = 40;

/** Line shares the UI offers. */
export const LINE_SHARES: readonly number[] = [0.1, 0.25, 0.5, 1];

/** True when the player's troops may stand on the district: their own land, or land of a nation at war with them. */
function isStandable(world: WorldState, player: PlayerNation, id: MesoRegionId): boolean {
  const region = getMesoById(world).get(id);
  const owner = getMilitaryRoutingOwners(world, player.nationId).get(id);
  return !!region && region.type !== "sea" && !!owner && (owner === player.nationId || isAtWar(player.nationId, owner, buildWarAdjacency(world.wars)));
}

/**
 * Returns the districts of a line that troops can stand on right now.
 *
 * @param world World to read.
 * @param player The possessed nation.
 * @param line The line to check.
 * @returns The standable districts in drawing order.
 */
export function getLineStations(world: WorldState, player: PlayerNation, line: PlayerLine): MesoRegionId[] {
  return line.districts.filter((id) => isStandable(world, player, id));
}

/**
 * Adds a front line made of the standable districts among the drawn ones.
 *
 * @param world World that holds the player nation.
 * @param districts Districts in drawing order.
 * @param share Share (0..1) of the army assigned to the line.
 * @returns The new line, or undefined when no drawn district can be stood on.
 */
export function addPlayerLine(world: WorldState, districts: readonly MesoRegionId[], share = 0.5): PlayerLine | undefined {
  const player = getPlayerNation(world);
  if (!player) return undefined;
  const unique = [...new Set(districts)].slice(0, MAX_LINE_DISTRICTS);
  const valid = unique.filter((id) => isStandable(world, player, id));
  if (!valid.length) return undefined;
  const lines = (player.lines ??= []);
  const line: PlayerLine = { id: Math.max(0, ...lines.map((item) => item.id)) + 1, districts: valid, share: clampShare(share) };
  lines.push(line);
  return line;
}

/**
 * Removes a line and recalls the troops that stood only on it.
 *
 * @param world World that holds the player nation.
 * @param lineId Id of the line.
 */
export function removePlayerLine(world: WorldState, lineId: number): void {
  const player = getPlayerNation(world);
  if (!player?.lines) return;
  const line = player.lines.find((item) => item.id === lineId);
  if (!line) return;
  player.lines = player.lines.filter((item) => item !== line);
  const kept = new Set(player.lines.flatMap((item) => item.districts));
  let removed = false;
  for (const [unitId, destination] of player.landOrders) {
    if (!line.districts.includes(destination) || kept.has(destination)) continue;
    player.landOrders.delete(unitId);
    removed = true;
  }
  if (removed) player.commandRevision += 1;
}

/**
 * Changes how much of the army a line holds.
 *
 * @param world World that holds the player nation.
 * @param lineId Id of the line.
 * @param share New share (0..1).
 */
export function setPlayerLineShare(world: WorldState, lineId: number, share: number): void {
  const line = getPlayerNation(world)?.lines?.find((item) => item.id === lineId);
  if (line) line.share = clampShare(share);
}

function clampShare(share: number): number {
  return Math.min(1, Math.max(0.05, share));
}

/**
 * Sends units to the stations of every line until each station holds its even share of the line's troops.
 *
 * @param world World to update.
 */
export function updatePlayerLines(world: WorldState): void {
  const player = getPlayerNation(world);
  if (!player?.lines?.length || player.commandMode !== "assisted") return;
  const land = world.units.filter((unit) => unit.domain === "land" && unit.nationId === player.nationId && unit.manpower > 0 && !isAmphibiousOwnedUnit(world, unit.id)).length;
  for (const line of player.lines) {
    const stations = getLineStations(world, player, line);
    if (!stations.length) continue;
    const each = Math.max(1, Math.ceil((line.share * land) / stations.length));
    for (const station of stations) {
      let present = 0;
      for (const destination of player.landOrders.values()) if (destination === station) present++;
      if (present < each) issuePlayerLandOrder(world, station, each - present);
    }
  }
}
