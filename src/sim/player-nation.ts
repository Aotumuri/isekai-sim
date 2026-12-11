import type { MesoRegionId } from "../worldgen/meso-region";
import type { UnitId } from "./unit";
import type { NationId } from "../worldgen/nation";
import { isNationActive } from "./nation-active";
import type { WorldState } from "./world-state";

export interface PlayerNation {
  nationId: NationId;
  automaticGovernment: boolean;
  /** When true the AI keeps running the economy, research and procurement while the player still decides diplomacy. */
  delegateEconomy?: boolean;
  navalOrders: Map<UnitId, MesoRegionId>;
  landOrders: Map<UnitId, MesoRegionId>;
  commandRevision: number;
  landingPlanIds: Set<string>;
  commandMode: "automatic" | "assisted" | "manual";
  /** Standing orders per enemy nation; a war without an entry is a defensive front. */
  fronts?: Map<NationId, PlayerFront>;
  /** Front lines the player drew: districts whose garrison is kept stationed there, in peace or war. */
  lines?: PlayerLine[];
  /** When true, defensive fronts keep offering white peace and accept harmless offers from the enemy. */
  autoCeasefire?: boolean;
  /** Recent occupation balance of each war, oldest first, for the war trend. */
  warHistory?: Map<NationId, { tick: number; balance: number }[]>;
}

/** A front line drawn on the map: a chain of districts that troops stand on. */
export interface PlayerLine {
  /** Stable id within the player nation. */
  id: number;
  /** Districts of the line in drawing order; own districts hold, enemy districts at war are pushed into. */
  districts: MesoRegionId[];
  /** Share (0..1) of all land units assigned to the whole line. */
  share: number;
}

/** How the player's army treats one enemy nation. */
export type FrontStance = "defend" | "offensive";

/** Standing orders for the war against one enemy nation. */
export interface PlayerFront {
  /** Defend leaves the troops to the AI commanders; offensive masses troops on one weak point at a time. */
  stance: FrontStance;
  /** Share (0..1) of all land units that may be committed to marching orders on this front. */
  commitment: number;
  /** The offensive's current concentrated attack. */
  thrust?: import("./player-offensive").FrontThrust;
}

export function getPlayerNation(world: WorldState): PlayerNation | undefined {
  const player = world.playerNation;
  if (player && world.nations.some((nation) => nation.id === player.nationId && isNationActive(nation))) {
    return player;
  }
  delete world.playerNation;
}

export function enterPlayerNation(world: WorldState, nationId: NationId): boolean {
  if (!world.nations.some((nation) => nation.id === nationId && isNationActive(nation))) return false;
  world.playerNation = { nationId, automaticGovernment: false, commandMode: "manual", landOrders: new Map(), navalOrders: new Map(), commandRevision: 0, landingPlanIds: new Set(), fronts: new Map(), autoCeasefire: false };
  for (const conference of world.peaceConferences ?? []) conference.approvals.delete(nationId);
  return true;
}

export function leavePlayerNation(world: WorldState): void {
  delete world.playerNation;
}

export function getManualPlayerNationId(world: WorldState): NationId | undefined {
  const player = getPlayerNation(world);
  return player?.commandMode === "manual" ? player.nationId : undefined;
}

export function getManualGovernmentId(world: WorldState): NationId | undefined {
  const player = getPlayerNation(world);
  return player && !player.automaticGovernment ? player.nationId : undefined;
}

/**
 * Returns the controlled nation when its economy, research and procurement are decided by the player.
 *
 * @param world World to read.
 * @returns The nation id, or undefined when no nation is controlled or the economy is delegated to the AI.
 */
export function getManualEconomyId(world: WorldState): NationId | undefined {
  const player = getPlayerNation(world);
  return player && !player.automaticGovernment && !player.delegateEconomy ? player.nationId : undefined;
}
