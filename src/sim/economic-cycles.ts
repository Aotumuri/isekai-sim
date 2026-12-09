// Moves each nation through booms, recessions and depressions that spread along trade ties.
import type { NationId } from "../worldgen/nation";
import { COMMERCE_YEAR, drawUnit, getCommerceState, recordCommerceHeadline, type EconomicPhase, type NationEconomy } from "./commerce-state";
import { getDomesticUnrest } from "./domestic-unrest";
import { getHarvestWeather, getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Tax revenue multiplier of each phase. */
export const PHASE_REVENUE_FACTORS: Readonly<Record<EconomicPhase, number>> = { boom: 1.2, stable: 1, recession: 0.85, depression: 0.65 };

/** Yearly domestic unrest pressure change of each phase. */
export const PHASE_UNREST: Readonly<Record<EconomicPhase, number>> = { boom: -3, stable: 0, recession: 2, depression: 5 };

/** Years a nation stays in a phase at least. */
export const MIN_PHASE_YEARS = 2;

/** Largest number of economic headlines per year, so booms and busts do not flood the feed. */
export const MAX_ECONOMY_HEADLINES = 1;

/** Share of nations in one mood that makes the whole world boom or slump. */
export const WORLD_MOOD_SHARE = 0.3;

/** Treasury balance below which a nation counts as broke, years of that before bankruptcy, and the bankruptcy toll. */
export const BROKE_BALANCE = 3;
export const BANKRUPTCY_YEARS = 3;

/** Cash a debased coinage raises, the unrest it causes, and the slow ticks before a nation may debase again (ten years). */
export const DEBASEMENT_CASH = 60;
export const DEBASEMENT_UNREST = 7;
export const DEBASEMENT_COOLDOWN = COMMERCE_YEAR * 10;
export const BANKRUPTCY_DESERTION = 0.15;
export const BANKRUPTCY_UNREST = 15;

/** Price levels at which expensive food or weapons drag a nation's economy. */
export const FOOD_DRAG_LEVEL = 1.4;
export const WEAPON_DRAG_LEVEL = 1.5;

const PHASE_RANK: Record<EconomicPhase, number> = { depression: 0, recession: 1, stable: 2, boom: 3 };

/**
 * Returns the tax revenue multiplier of a nation's current economic phase.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns 1 when the nation has no recorded cycle.
 */
export function getRevenueFactor(world: WorldState, nationId: NationId): number {
  return PHASE_REVENUE_FACTORS[world.commerce?.economies.get(nationId)?.phase ?? "stable"];
}

function nextPhase(current: EconomicPhase, score: number): EconomicPhase {
  if (score <= -1.4) return "depression";
  if (score >= 1) return "boom";
  if (current === "depression" && score < -0.6) return "depression";
  if (current === "boom" && score >= 0.4) return "boom";
  if (score <= -0.7 || (current === "recession" && score < -0.2)) return "recession";
  return "stable";
}

/**
 * Updates every nation's economic health once a year.
 * Harvests, hubs, blockades, wars and trade partners push the score, and the score decides the phase.
 *
 * @param world World to update.
 */
export function updateEconomicCycles(world: WorldState): void {
  const state = getCommerceState(world);
  const year = getWeatherYear(world);
  const scoreBefore = new Map<NationId, number>([...state.economies].map(([id, economy]) => [id, economy.score]));
  const hubsByOwner = new Map<NationId, { count: number; blockaded: boolean }>();
  for (const hub of state.hubs.values()) {
    const entry = hubsByOwner.get(hub.ownerId) ?? { count: 0, blockaded: false };
    hubsByOwner.set(hub.ownerId, { count: entry.count + 1, blockaded: entry.blockaded || !!hub.blockadedBy });
  }
  const partnerScore = new Map<NationId, { sum: number; weight: number }>();
  for (const [key, volume] of state.partnerVolume) {
    const [a, b] = key.split("|") as [NationId, NationId];
    for (const [self, other] of [[a, b], [b, a]] as const) {
      const entry = partnerScore.get(self) ?? { sum: 0, weight: 0 };
      partnerScore.set(self, { sum: entry.sum + (scoreBefore.get(other) ?? 0) * Math.min(volume, 200), weight: entry.weight + Math.min(volume, 200) });
    }
  }
  const changes: { nationId: NationId; phase: EconomicPhase; weight: number }[] = [];
  for (const nation of world.nations) {
    if (!isNationActive(nation)) { state.economies.delete(nation.id); continue; }
    const economy: NationEconomy = state.economies.get(nation.id) ?? { phase: "stable", score: 0, sinceSlowTick: world.time.slowTick };
    const weather = getHarvestWeather(world, nation.id, year);
    const hubs = hubsByOwner.get(nation.id);
    const wars = world.wars.filter((war) => war.nationAId === nation.id || war.nationBId === nation.id).length;
    const partners = partnerScore.get(nation.id);
    const priceDrag = (state.prices.food.multiplier > FOOD_DRAG_LEVEL ? -0.3 : 0) + (wars > 0 && state.prices.weapons.multiplier > WEAPON_DRAG_LEVEL ? -0.2 : 0);
    const drivers = priceDrag + (weather === "bumper" ? 0.3 : weather === "drought" ? -0.5 : 0)
      + Math.min(0.6, (hubs?.count ?? 0) * 0.3) - (hubs?.blockaded ? 1 : 0) - Math.min(0.75, wars * 0.25)
      + (partners && partners.weight > 0 ? partners.sum / partners.weight * 0.3 : 0)
      + (drawUnit(world, `cycle:${nation.id}:${year}`) - 0.5) * 1.2;
    economy.score = economy.score * 0.6 + drivers;
    const phase = nextPhase(economy.phase, economy.score);
    if (phase !== economy.phase && world.time.slowTick - economy.sinceSlowTick >= MIN_PHASE_YEARS * COMMERCE_YEAR) {
      if (PHASE_RANK[phase] <= 0 || PHASE_RANK[phase] === 3) changes.push({ nationId: nation.id, phase, weight: nation.treasury?.population ?? 0 });
      economy.phase = phase;
      economy.sinceSlowTick = world.time.slowTick;
    }
    // A treasury that stays empty for years ends in bankruptcy: soldiers desert and unrest spreads.
    economy.brokeYears = nation.treasury && nation.treasury.balance < BROKE_BALANCE ? (economy.brokeYears ?? 0) + 1 : 0;
    // A war-time nation with an empty treasury first clips its coinage, trading cash now for unrest.
    const atWar = world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id);
    if (nation.treasury && atWar && economy.brokeYears === 1 && world.time.slowTick - (economy.debasedSlowTick ?? -DEBASEMENT_COOLDOWN) >= DEBASEMENT_COOLDOWN) {
      economy.debasedSlowTick = world.time.slowTick;
      economy.brokeYears = 0;
      nation.treasury.balance += DEBASEMENT_CASH;
      if (hasPoliticalTurbulence(world)) { const unrest = getDomesticUnrest(world, nation.id); unrest.pressure = Math.min(100, unrest.pressure + DEBASEMENT_UNREST); }
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Coin debased in ${getNationName(world, nation.id)}: an empty treasury clips the coinage to pay for the war.` });
    }
    if (economy.brokeYears >= BANKRUPTCY_YEARS) {
      economy.brokeYears = 0;
      for (const unit of world.units) if (unit.nationId === nation.id && unit.domain === "land") unit.manpower *= 1 - BANKRUPTCY_DESERTION;
      if (hasPoliticalTurbulence(world)) { const unrest = getDomesticUnrest(world, nation.id); unrest.pressure = Math.min(100, unrest.pressure + BANKRUPTCY_UNREST); }
      recordCommerceHeadline(world, "state-bankruptcy", [nation.id], [], `${nation.id} went bankrupt; unpaid soldiers desert and unrest spreads.`);
    }
    state.economies.set(nation.id, economy);
    if (hasPoliticalTurbulence(world) && PHASE_UNREST[economy.phase] !== 0) {
      const unrest = getDomesticUnrest(world, nation.id);
      unrest.pressure = Math.min(100, Math.max(0, unrest.pressure + PHASE_UNREST[economy.phase]));
    }
  }
  for (const change of changes.sort((a, b) => b.weight - a.weight || (a.nationId < b.nationId ? -1 : 1)).slice(0, MAX_ECONOMY_HEADLINES)) {
    recordCommerceHeadline(world, change.phase === "boom" ? "economic-boom" : "depression", [change.nationId], [],
      change.phase === "boom" ? `${change.nationId} is enjoying an economic boom.` : `${change.nationId} has fallen into a depression.`);
  }
  announceWorldMood(world);
}

function announceWorldMood(world: WorldState): void {
  const state = getCommerceState(world);
  const total = state.economies.size;
  if (total < 4) return;
  const slumping = [...state.economies.values()].filter((economy) => PHASE_RANK[economy.phase] <= 1).length / total;
  const booming = [...state.economies.values()].filter((economy) => economy.phase === "boom").length / total;
  const mood = slumping >= WORLD_MOOD_SHARE ? "depression" : booming >= WORLD_MOOD_SHARE ? "boom" : state.worldMood !== "normal" && Math.max(slumping, booming) > WORLD_MOOD_SHARE / 2 ? state.worldMood : "normal";
  if (mood === state.worldMood) return;
  state.worldMood = mood;
  if (mood === "depression") recordCommerceHeadline(world, "world-depression", [], [String(getWeatherYear(world) + 1)], "A great depression grips the world as trade collapses.");
  else if (mood === "boom") recordCommerceHeadline(world, "world-boom", [], [String(getWeatherYear(world) + 1)], "A world-wide economic boom lifts every trading nation.");
}
