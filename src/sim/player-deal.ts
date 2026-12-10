// Holds the possessed nation's territory deal basket and turns it into an exchange, an ultimatum or peace terms.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getUltimatumIssue, openDiplomaticCrisis, type UltimatumIssue } from "./diplomatic-crises";
import { acceptPeaceOffer, assessPeaceOffer, getPeaceTermsIssue, proposePeaceTerms, whitePeaceTerms } from "./war-negotiations";
import { getTerritorialClaim } from "./territorial-claims";
import { getExchangeIssue, proposeTerritorialExchange, territorialValue, willAcceptTerritorialOffer, type ExchangeIssue } from "./territorial-deals";
import { findWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Minimum territorial claim that justifies demanding a district by ultimatum. */
export const DEMAND_CLAIM_MINIMUM = 20;

/** Districts the player has picked for a deal with one partner. */
export interface DealBasket {
  partnerId: NationId;
  /** Districts the player gives. */
  offered: MesoRegionId[];
  /** Districts the player wants. */
  requested: MesoRegionId[];
}

/** How the basket can be sent. */
export type DealMode = "exchange" | "demand" | "peace";

/** Outcome of sending a basket. */
export interface DealResult {
  ok: boolean;
  /** Plain-English reason or summary key understood by the UI layer. */
  code: "sent" | "peace-signed" | "peace-sent" | "refused" | "invalid";
  /** Simulation text explaining a peace-terms refusal. */
  detail?: string;
}

const baskets = new WeakMap<WorldState, DealBasket>();

/**
 * Returns the basket for a partner; picking a different partner starts an empty basket.
 *
 * @param world World the basket belongs to.
 * @param partnerId The nation the deal is with.
 * @returns The live basket.
 */
export function getDealBasket(world: WorldState, partnerId: NationId): DealBasket {
  let basket = baskets.get(world);
  if (!basket || basket.partnerId !== partnerId) {
    basket = { partnerId, offered: [], requested: [] };
    baskets.set(world, basket);
  }
  return basket;
}

/**
 * Adds a district to, or removes it from, one side of the basket.
 *
 * @param world World the basket belongs to.
 * @param partnerId The nation the deal is with.
 * @param side Which side the district goes on.
 * @param id The district.
 */
export function toggleDealDistrict(world: WorldState, partnerId: NationId, side: "offered" | "requested", id: MesoRegionId): void {
  const list = getDealBasket(world, partnerId)[side];
  const index = list.indexOf(id);
  if (index >= 0) list.splice(index, 1); else list.push(id);
}

/**
 * Empties the basket.
 *
 * @param world World the basket belongs to.
 */
export function clearDealBasket(world: WorldState): void {
  baskets.delete(world);
}

/**
 * Judges how the partner would see the basket.
 *
 * @param world World to read.
 * @param actor The player's nation.
 * @param basket The basket.
 * @returns Values from the partner's point of view and whether an exchange would be accepted.
 */
export function assessDeal(world: WorldState, actor: NationId, basket: DealBasket): { receives: number; gives: number; likelyAccepted: boolean } {
  const draft = { id: -1, proposerId: actor, targetId: basket.partnerId, offered: basket.offered, requested: basket.requested,
    createdAtSlowTick: world.time.slowTick, expiresAtSlowTick: world.time.slowTick + 60, status: "pending" as const };
  return { receives: Math.round(territorialValue(world, basket.partnerId, basket.offered)), gives: Math.round(territorialValue(world, basket.partnerId, basket.requested)),
    likelyAccepted: willAcceptTerritorialOffer(world, draft) };
}

/** Why the demand cannot be sent: a claim shortfall, or an ultimatum issue. */
export type DemandIssue = UltimatumIssue | { code: "claim" | "empty"; need?: number; have?: number };

/**
 * Explains why a demand by ultimatum cannot be sent.
 *
 * @param world World to read.
 * @param actor The player's nation.
 * @param basket The basket; only its requested districts count.
 * @returns The first blocking reason, or undefined.
 */
export function getDemandIssue(world: WorldState, actor: NationId, basket: DealBasket): DemandIssue | undefined {
  if (!basket.requested.length) return { code: "empty" };
  const weak = basket.requested.filter((id) => getTerritorialClaim(world, actor, id) < DEMAND_CLAIM_MINIMUM).length;
  if (weak) return { code: "claim", need: DEMAND_CLAIM_MINIMUM, have: weak };
  return getUltimatumIssue(world, actor, basket.partnerId);
}

/**
 * Explains why exchange terms cannot be sent.
 *
 * @param world World to read.
 * @param actor The player's nation.
 * @param basket The basket.
 * @returns The first blocking reason, or undefined.
 */
export function getBasketExchangeIssue(world: WorldState, actor: NationId, basket: DealBasket): ExchangeIssue | undefined {
  return getExchangeIssue(world, actor, basket.partnerId, basket.offered, basket.requested);
}

/**
 * Returns the sim's complaint about peace terms made from the basket, if any.
 *
 * @param world World to read.
 * @param actor The player's nation.
 * @param basket The basket.
 * @returns The refusal text, or null when the terms are valid.
 */
export function getBasketPeaceIssue(world: WorldState, actor: NationId, basket: DealBasket): string | null {
  return getPeaceTermsIssue(world, actor, basket.partnerId, peaceTermsOf(basket));
}

function peaceTermsOf(basket: DealBasket) {
  return { ...whitePeaceTerms(), demandedRegionIds: [...basket.requested], offeredRegionIds: [...basket.offered] };
}

/**
 * Sends the basket in the chosen form and clears it on success.
 *
 * @param world World to change.
 * @param actor The player's nation.
 * @param basket The basket.
 * @param mode Exchange, demand (ultimatum) or peace terms.
 * @returns What happened.
 */
export function submitDeal(world: WorldState, actor: NationId, basket: DealBasket, mode: DealMode): DealResult {
  const partner = basket.partnerId;
  let result: DealResult;
  if (mode === "exchange") {
    result = proposeTerritorialExchange(world, actor, partner, [...basket.offered], [...basket.requested]) ? { ok: true, code: "sent" } : { ok: false, code: "refused" };
  } else if (mode === "demand") {
    result = openDiplomaticCrisis(world, actor, partner, [...basket.requested]) ? { ok: true, code: "sent" } : { ok: false, code: "refused" };
  } else {
    const terms = peaceTermsOf(basket);
    const issue = getPeaceTermsIssue(world, actor, partner, terms);
    if (issue || !findWar(world.wars, actor, partner) || !proposePeaceTerms(world, actor, partner, terms)) {
      result = { ok: false, code: "invalid", detail: issue ?? undefined };
    } else {
      const accepted = assessPeaceOffer(world, partner, actor, terms).accepts && acceptPeaceOffer(world, partner, actor);
      result = { ok: true, code: accepted ? "peace-signed" : "peace-sent" };
    }
  }
  if (result.ok) clearDealBasket(world);
  return result;
}
