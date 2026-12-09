// Shared state, constants and helpers of the commerce systems: market prices, trade hubs, economic cycles, merchant guilds and mercenaries.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { identityHash, getNationName } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Slow ticks in one in-world commerce year. */
export const COMMERCE_YEAR = 36;

/** Slow ticks between market price updates (a quarter). */
export const PRICE_INTERVAL = 9;

/** Resources whose price floats on the world market. */
export const PRICED_RESOURCES = ["steel", "fuel", "weapons", "copper", "rubber", "tungsten", "food"] as const;
export type PricedResource = (typeof PRICED_RESOURCES)[number];

/** Price level of one commodity on the world market. */
export interface CommodityPrice {
  /** Current price relative to the base value (1 = normal). */
  multiplier: number;
  /** Recent quarterly multipliers, oldest first. */
  history: number[];
  /** Ongoing supply or demand shock. */
  shock?: { delta: number; quartersLeft: number };
  /** Extreme level already announced and not yet normalized. */
  alert?: "surge" | "crash";
}

/** A trade hub: a port or city whose traffic made it a center of commerce. */
export interface TradeHub {
  regionId: MesoRegionId;
  ownerId: NationId;
  name: string;
  /** Decaying sum of the goods that moved through the hub. */
  traffic: number;
  /** Highest traffic ever reached. */
  peakTraffic: number;
  /** Toll the owner takes from foreign traders, in percent of goods value. */
  tollPercent: number;
  /** Total cash the hub has earned its owner in tolls. */
  tollsCollected: number;
  foundedSlowTick: number;
  /** Nation whose fleet currently blockades the hub. */
  blockadedBy?: NationId;
}

/** Business cycle phase of a nation. */
export type EconomicPhase = "boom" | "stable" | "recession" | "depression";

/** Economic standing of one nation. */
export interface NationEconomy {
  phase: EconomicPhase;
  /** Smoothed health score: positive is prosperous, negative is struggling. */
  score: number;
  sinceSlowTick: number;
  /** Consecutive years with an empty treasury. */
  brokeYears?: number;
  /** Slow tick of the last coin debasement. */
  debasedSlowTick?: number;
}

/** A guild of merchants based in a trade hub. */
export interface MerchantGuild {
  id: string;
  /** Hub name the guild is called after. */
  hubName: string;
  regionId: MesoRegionId;
  nationId: NationId;
  wealth: number;
  /** Political weight over the host nation, 0-100. */
  influence: number;
  /** War loan the guild is still owed. */
  debt: number;
  debtYears: number;
  foundedSlowTick: number;
  lobbyCooldownUntil: number;
  /** Years the guild has been without a hub. */
  homelessYears: number;
}

/** A free company of hired soldiers. */
export interface MercenaryCompany {
  id: string;
  name: string;
  /** Fighting quality, 1-10; falls with casualties. */
  strength: number;
  fame: number;
  employerId?: NationId;
  /** Slow tick at which the current contract ends. */
  contractEndsSlowTick: number;
  /** Cash paid per commerce year. */
  wage: number;
  unpaidYears: number;
  /** Years spent without an employer. */
  idleYears?: number;
  foundedSlowTick: number;
}

/** A loan one nation made to another. */
export interface StateLoan {
  id: string;
  lenderId: NationId;
  borrowerId: NationId;
  /** Principal plus interest still owed. */
  debt: number;
  years: number;
}

/** Everything the commerce systems remember about the world. */
export interface CommerceState {
  prices: Record<PricedResource, CommodityPrice>;
  /** Units of each resource delivered since the last price update. */
  tradeFlow: Partial<Record<PricedResource, number>>;
  /** Decaying value of goods handled by each port or city region. */
  traffic: Map<MesoRegionId, number>;
  /** Decaying trade volume of each unordered nation pair. */
  partnerVolume: Map<string, number>;
  hubs: Map<MesoRegionId, TradeHub>;
  /** Tolls paid by each payer toward each hub owner ("payer>owner") in the current year. */
  tollLedger: Map<string, { paid: number; count: number }>;
  /** Embargoes imposed over trade disputes, with the slow tick they began. */
  disputeEmbargoes: Map<string, number>;
  /** Nation pairs (pairKey) that trade toll-free in a customs union. */
  customsUnions: Set<string>;
  economies: Map<NationId, NationEconomy>;
  guilds: MerchantGuild[];
  companies: MercenaryCompany[];
  loans: StateLoan[];
  nextLoan: number;
  /** Shipments lost to pirates. */
  raidLosses: number;
  nextGuild: number;
  nextCompany: number;
  lastPriceTick: number;
  /** Slow tick of the latest headline of each kind, for cooldowns. */
  headlineTicks: Map<string, number>;
  /** Slow tick of the latest price headline. */
  lastPriceHeadlineTick: number;
  /** Slow tick of the latest dispute embargo of each ordered pair ("payer>owner"). */
  embargoHistory: Map<string, number>;
  lastYearTick: number;
  /** World-wide economic mood already announced. */
  worldMood: "normal" | "boom" | "depression";
}

/**
 * Tells whether the commerce systems run in this world.
 *
 * @param world World to test.
 * @returns True when trade and diplomacy are both enabled.
 */
export function isCommerceActive(world: WorldState): boolean {
  return world.settings?.tradeEnabled === true && getWarDeclarationMode(world) === "diplomacy";
}

/**
 * Returns the commerce state, creating it on first use.
 *
 * @param world World that owns the state.
 * @returns The mutable commerce state.
 */
export function getCommerceState(world: WorldState): CommerceState {
  if (world.commerce) return world.commerce;
  const prices = {} as Record<PricedResource, CommodityPrice>;
  for (const resource of PRICED_RESOURCES) prices[resource] = { multiplier: 1, history: [1] };
  return world.commerce = { prices, tradeFlow: {}, traffic: new Map(), partnerVolume: new Map(), hubs: new Map(), tollLedger: new Map(),
    disputeEmbargoes: new Map(), customsUnions: new Set(), economies: new Map(), guilds: [], companies: [], loans: [], nextLoan: 0, raidLosses: 0, nextGuild: 0, nextCompany: 0,
    headlineTicks: new Map(), lastPriceTick: -1, lastPriceHeadlineTick: -1000, embargoHistory: new Map(), lastYearTick: -1, worldMood: "normal" };
}

/**
 * Builds the key of an unordered nation pair.
 *
 * @param a First nation.
 * @param b Second nation.
 * @returns A stable key independent of argument order.
 */
export function pairKey(a: NationId, b: NationId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Draws a deterministic number in [0, 1) from the world seed.
 *
 * @param world World whose seed is used.
 * @param label Distinguishes independent draws.
 * @returns A repeatable pseudo-random number.
 */
export function drawUnit(world: WorldState, label: string): number {
  return (identityHash(`${world.worldSeed ?? 0}:${label}`) % 10_000) / 10_000;
}

const SYLLABLE_START = ["Val", "Mar", "Ker", "Tor", "Sel", "Bra", "Ost", "Lin", "Dra", "Pel", "Hav", "Nor", "Ysa", "Cor", "Zan", "Ful"];
const SYLLABLE_END = ["den", "mouth", "port", "ia", "wick", "heim", "stad", "ria", "ton", "burg", "mere", "chester", "vik", "ara"];

/**
 * Invents a stable place name from a region id.
 *
 * @param world World whose seed is used.
 * @param regionId Region to name.
 * @returns A short alphabetic place name.
 */
export function createPlaceName(world: WorldState, regionId: MesoRegionId): string {
  const h = identityHash(`${world.worldSeed ?? 0}:place:${regionId}`);
  return `${SYLLABLE_START[h % SYLLABLE_START.length]}${SYLLABLE_END[Math.floor(h / 16) % SYLLABLE_END.length]}`;
}

/** Slow ticks that must pass between two headlines of a frequent kind, so the feed stays readable. */
export const HEADLINE_COOLDOWNS: Readonly<Record<string, number>> = { "mercenary-hired": 108, "shipment-raided": 36, "trade-embargo": 18, "trade-fair": 36, "economic-boom": 18, "customs-union": 18, "hub-captured": 36, "customs-union-ended": 36 };

/**
 * Records a commerce event that the chronicle shows as a structured headline.
 *
 * @param world World that receives the event.
 * @param kind Chronicle headline kind.
 * @param nationIds Nations involved, in headline order.
 * @param names Further display names, appended after the nation names.
 * @param message Plain English log message.
 */
export function recordCommerceHeadline(world: WorldState, kind: string, nationIds: NationId[], names: string[], message: string): void {
  const state = getCommerceState(world);
  const cooldown = HEADLINE_COOLDOWNS[kind] ?? 0;
  if (cooldown > 0 && world.time.slowTick - (state.headlineTicks.get(kind) ?? -cooldown) < cooldown) return;
  state.headlineTicks.set(kind, world.time.slowTick);
  recordSimulationEvent(world, { category: "trade", nationIds, message,
    headline: { kind, names: [...nationIds.map((id) => getNationName(world, id, "short")), ...names] } });
}
