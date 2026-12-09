// Escalates resented tolls and blockades into embargoes and, in the end, trade wars.
import type { NationId } from "../worldgen/nation";
import { COMMERCE_YEAR, drawUnit, getCommerceState, isCommerceActive, recordCommerceHeadline } from "./commerce-state";
import { getRelation, isDiplomaticallyProtected } from "./diplomacy";
import { getNationalMilitaryStrength, startDiplomaticWar } from "./diplomatic-crises";
import { hasWarApproach } from "./maritime-war-readiness";
import { isNationActive } from "./nation-active";
import { hasTradeEmbargo, setTradeEmbargo } from "./trade-embargo";
import { findWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Grievance at which an aggrieved trader embargoes the nation that taxes or blockades it. */
export const EMBARGO_GRIEVANCE = 25;

/** Grievance and tension at which an embargo may become a war. */
export const TRADE_WAR_GRIEVANCE = 40;
export const TRADE_WAR_TENSION = 45;

/** Yearly chance (fraction) that a ripe trade dispute becomes a war. */
export const TRADE_WAR_CHANCE = 0.25;

/** Slow ticks after which a dispute embargo is lifted (four years). */
export const DISPUTE_EMBARGO_DURATION = COMMERCE_YEAR * 4;

/** Slow ticks before the same pair may be embargoed again (eight years). */
export const EMBARGO_COOLDOWN = COMMERCE_YEAR * 8;

/** Grievance below which an embargo is lifted early. */
const DISPUTE_CALM_GRIEVANCE = 12;

/**
 * Reviews this year's toll and blockade grievances: injured traders embargo the offender, and some embargoes become trade wars.
 * Must run before the hub review clears the toll ledger.
 *
 * @param world World to update.
 */
export function updateTradeDisputes(world: WorldState): void {
  if (!isCommerceActive(world)) return;
  const state = getCommerceState(world);
  for (const [key, startedAt] of [...state.disputeEmbargoes]) {
    const [payer, owner] = key.split(">") as [NationId, NationId];
    if (world.time.slowTick - startedAt >= DISPUTE_EMBARGO_DURATION || getRelation(world, payer, owner).grievance < DISPUTE_CALM_GRIEVANCE) {
      setTradeEmbargo(world, payer, owner, false);
      state.disputeEmbargoes.delete(key);
    }
  }
  const active = new Set(world.nations.filter(isNationActive).map(({ id }) => id));
  for (const [key, entry] of [...state.tollLedger].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [payerId, ownerId] = key.split(">") as [NationId, NationId];
    if (!active.has(payerId) || !active.has(ownerId) || findWar(world.wars, payerId, ownerId)) continue;
    const relation = getRelation(world, payerId, ownerId);
    relation.grievance = Math.min(100, relation.grievance + Math.min(15, entry.paid / 8));
    if (relation.grievance >= EMBARGO_GRIEVANCE && !hasTradeEmbargo(world, payerId, ownerId) &&
      world.time.slowTick - (state.embargoHistory.get(key) ?? -EMBARGO_COOLDOWN) >= EMBARGO_COOLDOWN && setTradeEmbargo(world, payerId, ownerId, true)) {
      state.disputeEmbargoes.set(key, world.time.slowTick);
      state.embargoHistory.set(key, world.time.slowTick);
      recordCommerceHeadline(world, "trade-embargo", [payerId, ownerId], [], `${payerId} embargoed ${ownerId} over tolls and blockades.`);
      continue;
    }
    if (relation.grievance < TRADE_WAR_GRIEVANCE || relation.tension < TRADE_WAR_TENSION || relation.crisis ||
      isDiplomaticallyProtected(world, payerId, ownerId) || !hasWarApproach(world, payerId, ownerId) ||
      getNationalMilitaryStrength(world, payerId) < getNationalMilitaryStrength(world, ownerId) * 0.6) continue;
    if (drawUnit(world, `tradewar:${key}:${world.time.slowTick}`) < TRADE_WAR_CHANCE &&
      startDiplomaticWar(world, payerId, ownerId, "trade-dispute")) joinTradeWar(world, payerId, ownerId, [...state.tollLedger.keys()]);
  }
}

/** Chance (fraction) that each other nation squeezed by the same toll-taker joins a trade war against it. */
export const TRADE_WAR_JOIN_CHANCE = 0.5;

/**
 * Lets the other nations that also pay and resent the same toll-taker join a trade war against it.
 *
 * @param world World to update.
 * @param payerId Nation that started the war.
 * @param ownerId Toll-taker under attack.
 * @param ledgerKeys Toll ledger keys of the form "payer>owner".
 */
export function joinTradeWar(world: WorldState, payerId: NationId, ownerId: NationId, ledgerKeys: string[]): void {
  for (const key of [...ledgerKeys].sort()) {
    const [otherId, targetId] = key.split(">") as [NationId, NationId];
    if (targetId !== ownerId || otherId === payerId) continue;
    if (getRelation(world, otherId, ownerId).grievance < EMBARGO_GRIEVANCE) continue;
    if (drawUnit(world, `tradewar-join:${key}:${world.time.slowTick}`) < TRADE_WAR_JOIN_CHANCE) startDiplomaticWar(world, otherId, ownerId, "trade-dispute");
  }
}
