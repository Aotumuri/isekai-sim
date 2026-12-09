// Lets an outside observer act as a god: strike or bless a nation, stir or calm its people, or end its ruler's life.
import { recordSimulationEvent } from "./simulation-settings";
import { applyFamineDeaths, collectFoodDistricts } from "./food-supply";
import { EARTHQUAKE_MORTALITY, EARTHQUAKE_REPAIR_COST, EPIDEMIC_MORTALITY, GOLDEN_AGE_CASH, GOLDEN_AGE_UNREST_RELIEF, getWeatherYear, LOCUST_STOCK_LOSS } from "./harvest-weather";
import { fastTicksToDays } from "./time";
import { isNationActive } from "./nation-active";
import { getRelation } from "./diplomacy";
import { startDiplomaticWar } from "./diplomatic-crises";
import { concludePeace } from "./diplomatic-peace";
import { getAdjacentNationPairs } from "./world-cache";
import { installHeir } from "./rulers";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Every power a god can use on a nation. */
export const DIVINE_POWERS = ["plague", "earthquake", "locusts", "golden-age", "bounty", "unrest", "calm", "smite-ruler", "incite-war", "peace"] as const;

/** One divine power key. */
export type DivinePower = (typeof DIVINE_POWERS)[number];

/** Domestic unrest pressure that stirring or calming a people moves. */
export const DIVINE_UNREST_SHIFT = 30;

/** Grain a bounty adds, in years of the nation's harvest. */
export const BOUNTY_HARVEST_YEARS = 1;

/** Share of heirs (percent) disputed after a ruler is smitten. */
export const SMITE_DISPUTE_PERCENT = 50;

/** Faith points each power costs. */
export const DIVINE_POWER_COSTS: Readonly<Record<DivinePower, number>> = {
  plague: 4, earthquake: 4, locusts: 3, "golden-age": 3, bounty: 2, unrest: 2, calm: 1, "smite-ruler": 5, "incite-war": 4, peace: 3,
};

/** Most faith points a god can hold, the in-world days to earn one, and the starting amount. */
export const FAITH_CAP = 10;
export const FAITH_DAYS_PER_POINT = 30;
export const FAITH_START = 5;

/** The god's store of faith, refilled by the passing of in-world time. */
export interface DivineFaith {
  points: number;
  /** Fast tick at which the points were last settled. */
  tick: number;
}

/**
 * Settles and returns the faith the god holds now.
 *
 * @param world World whose clock refills the faith.
 * @returns Whole faith points available.
 */
export function getFaithPoints(world: WorldState): number {
  const faith = world.divineFaith ??= { points: FAITH_START, tick: world.time.fastTick };
  const earned = Math.floor(fastTicksToDays(world.time.fastTick - faith.tick) / FAITH_DAYS_PER_POINT);
  if (earned > 0) {
    faith.points = Math.min(FAITH_CAP, faith.points + earned);
    faith.tick = world.time.fastTick;
  }
  return Math.floor(faith.points);
}

/**
 * Tells whether a nation can be the target of divine powers.
 *
 * @param world World to read.
 * @param nationId Nation to test.
 * @returns True when the nation is still on the map.
 */
export function canInvokeDivinePower(world: WorldState, nationId: NationId): boolean {
  return world.nations.some((nation) => nation.id === nationId && isNationActive(nation));
}

function shiftUnrest(world: WorldState, nationId: NationId, delta: number): void {
  const unrest = world.domesticUnrest?.byNationId.get(nationId);
  if (unrest) unrest.pressure = Math.max(0, Math.min(100, unrest.pressure + delta));
}

/**
 * Invokes a divine power on a nation and records it in the chronicle.
 *
 * @param world World to change.
 * @param nationId Nation the power falls upon.
 * @param power Power to invoke.
 * @returns True when the power took effect; false when faith is short or it cannot apply.
 */
export function invokeDivinePower(world: WorldState, nationId: NationId, power: DivinePower): boolean {
  if (getFaithPoints(world) < DIVINE_POWER_COSTS[power]) return false;
  const applied = applyDivinePower(world, nationId, power);
  if (applied) world.divineFaith!.points -= DIVINE_POWER_COSTS[power];
  return applied;
}

function applyDivinePower(world: WorldState, nationId: NationId, power: DivinePower): boolean {
  const nation = world.nations.find((item) => item.id === nationId);
  if (!nation || !isNationActive(nation)) return false;
  const districts = collectFoodDistricts(world).get(nationId)?.ids ?? [];
  const note = (message: string) => recordSimulationEvent(world, { category: "politics", nationIds: [nationId], message });
  const mourn = (mortality: number) => {
    applyFamineDeaths(world, districts, mortality);
    world.populationRevision = (world.populationRevision ?? 0) + 1;
  };
  switch (power) {
    case "plague":
      mourn(EPIDEMIC_MORTALITY);
      note(`Divine plague in ${nationId}: the gods send a sickness that takes ${Math.round(EPIDEMIC_MORTALITY * 100)}% of the population.`);
      return true;
    case "earthquake":
      mourn(EARTHQUAKE_MORTALITY);
      if (nation.treasury) nation.treasury.balance = Math.max(0, nation.treasury.balance - EARTHQUAKE_REPAIR_COST);
      note(`Divine earthquake in ${nationId}: the ground splits, ${Math.round(EARTHQUAKE_MORTALITY * 100)}% of the population dies and repairs cost ${EARTHQUAKE_REPAIR_COST} cash.`);
      return true;
    case "locusts":
      if (nation.food) nation.food.stock *= 1 - LOCUST_STOCK_LOSS;
      note(`Divine locusts in ${nationId}: a swarm devours ${Math.round(LOCUST_STOCK_LOSS * 100)}% of the grain reserve.`);
      return true;
    case "golden-age":
      if (nation.treasury) nation.treasury.balance += GOLDEN_AGE_CASH;
      shiftUnrest(world, nationId, -GOLDEN_AGE_UNREST_RELIEF);
      note(`Divine golden age in ${nationId}: the gods smile, unrest eases and ${GOLDEN_AGE_CASH} cash fills the treasury.`);
      return true;
    case "bounty":
      if (nation.food) nation.food.stock += nation.food.harvest * BOUNTY_HARVEST_YEARS;
      note(`Divine bounty in ${nationId}: the granaries overflow with a miraculous harvest.`);
      return true;
    case "unrest":
      shiftUnrest(world, nationId, DIVINE_UNREST_SHIFT);
      note(`Divine discontent in ${nationId}: whispers of rebellion spread among the people.`);
      return true;
    case "calm":
      shiftUnrest(world, nationId, -DIVINE_UNREST_SHIFT);
      note(`Divine peace in ${nationId}: a calm descends upon the people.`);
      return true;
    case "incite-war": {
      // The nation turns on the neighbor that likes it least.
      const neighbors = getAdjacentNationPairs(world)
        .map(([a, b]) => (a === nationId ? b : b === nationId ? a : null))
        .filter((id): id is NationId => id !== null && canInvokeDivinePower(world, id))
        .sort((x, y) => getRelation(world, nationId, x).opinion - getRelation(world, nationId, y).opinion);
      for (const targetId of neighbors) {
        if (startDiplomaticWar(world, nationId, targetId) || startDiplomaticWar(world, nationId, targetId, "trade-dispute")) {
          note(`Divine war in ${nationId}: the gods whisper of vengeance and ${nationId} marches on ${targetId}.`);
          return true;
        }
      }
      return false;
    }
    case "peace": {
      const wars = world.wars.filter((war) => war.nationAId === nationId || war.nationBId === nationId);
      if (!wars.length) return false;
      for (const war of wars) concludePeace(world, war.nationAId, war.nationBId, "divine intervention");
      note(`Divine peace treaty in ${nationId}: the gods end every war the nation fights.`);
      return true;
    }
    case "smite-ruler": {
      const ruler = nation.ruler;
      if (!ruler) return false;
      note(`Ruler smitten in ${nationId}: ${ruler.name} is struck down by the gods.`);
      installHeir(world, nation, getWeatherYear(world), SMITE_DISPUTE_PERCENT);
      return true;
    }
  }
}
