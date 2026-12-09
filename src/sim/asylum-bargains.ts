// Turns large refugee flows across a border into diplomacy: the host gains standing, the nation that people flee from resents the shelter.
import { getDiplomacyState, getRelation } from "./diplomacy";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { RefugeeFlow } from "./outbreaks";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Refugees (summed per pair in one migration round) needed before the neighbours react. */
export const ASYLUM_MIN_REFUGEES = 30;

/** Grievance and tension the source nation gains against its host, and influence the host gains. */
export const ASYLUM_GRIEVANCE = 4;
export const ASYLUM_TENSION = 2;
export const ASYLUM_INFLUENCE = 2;

/** Slow ticks before the same pair is announced again (two years). */
export const ASYLUM_COOLDOWN = 72;

/**
 * Reacts to the refugee flows of one migration round.
 *
 * @param world World to update.
 * @param flows Cross-border flows, from a district of one nation to a district of its neighbour.
 */
export function settleAsylumBargains(world: WorldState, flows: readonly Pick<RefugeeFlow, "fromId" | "toId" | "amount">[]): void {
  if (!hasPoliticalTurbulence(world)) return;
  const owners = getOwnerByMesoId(world);
  const totals = new Map<string, { sourceId: NationId; hostId: NationId; amount: number }>();
  for (const flow of flows) {
    const sourceId = owners.get(flow.fromId), hostId = owners.get(flow.toId);
    if (!sourceId || !hostId || sourceId === hostId) continue;
    const key = `${sourceId}>${hostId}`;
    const entry = totals.get(key) ?? { sourceId, hostId, amount: 0 };
    entry.amount += flow.amount;
    totals.set(key, entry);
  }
  const ledger = world.asylumLedger ??= new Map();
  for (const [key, { sourceId, hostId, amount }] of [...totals].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (amount < ASYLUM_MIN_REFUGEES || world.time.slowTick - (ledger.get(key) ?? -ASYLUM_COOLDOWN) < ASYLUM_COOLDOWN) continue;
    ledger.set(key, world.time.slowTick);
    const relation = getRelation(world, sourceId, hostId);
    relation.grievance = Math.min(100, relation.grievance + ASYLUM_GRIEVANCE);
    relation.tension = Math.min(100, relation.tension + ASYLUM_TENSION);
    const influence = getDiplomacyState(world).influenceByNationId;
    influence.set(hostId, (influence.get(hostId) ?? 30) + ASYLUM_INFLUENCE);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [sourceId, hostId],
      message: `Asylum: ${getNationName(world, hostId)} shelters about ${Math.round(amount)} refugees fleeing ${getNationName(world, sourceId)}, which resents it.` });
  }
}
