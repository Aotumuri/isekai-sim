// Samples each nation's land share over time so the rise and fall of powers can be charted.
import { isNationActive } from "./nation-active";
import { getRegionalPopulations } from "./regional-population";
import { getOwnerByMesoId } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** One sampled moment of the land distribution. */
export interface PowerSample {
  /** Fast tick of the sample. */
  fastTick: number;
  /** Land share from 0 to 1 per active nation. */
  shares: Map<NationId, number>;
  /** Population share from 0 to 1 per active nation. */
  populationShares?: Map<NationId, number>;
  /** Treasury share from 0 to 1 per active nation. */
  wealthShares?: Map<NationId, number>;
}

/** What a power chart measures. */
export type PowerMetric = "land" | "population" | "wealth";

/** Mutable observer state kept outside WorldState. */
export interface PowerHistory {
  samples: PowerSample[];
  /** Fast tick of the newest sample, or null before the first one. */
  lastTick: number | null;
}

/** Days between samples. */
export const POWER_SAMPLE_INTERVAL = 30;
/** Maximum retained samples. */
export const POWER_SAMPLE_LIMIT = 240;

/**
 * Creates an empty history.
 *
 * @returns A history without samples.
 */
export function createPowerHistory(): PowerHistory {
  return { samples: [], lastTick: null };
}

/**
 * Records a sample when enough world time has passed since the last one.
 *
 * @param world World to read.
 * @param history History to extend.
 * @returns True when a sample was added.
 */
export function recordPowerHistory(world: WorldState, history: PowerHistory): boolean {
  const tick = world.time.fastTick;
  if (history.lastTick !== null && tick - history.lastTick < POWER_SAMPLE_INTERVAL) return false;
  const active = world.nations.filter(isNationActive);
  const total = active.reduce((sum, nation) => sum + nation.macroRegionIds.length, 0);
  if (!total) return false;
  const owners = getOwnerByMesoId(world), populations = new Map<NationId, number>(), cash = new Map<NationId, number>();
  for (const [districtId, population] of getRegionalPopulations(world)) {
    const owner = owners.get(districtId);
    if (owner) populations.set(owner, (populations.get(owner) ?? 0) + population.size);
  }
  for (const nation of active) cash.set(nation.id, Math.max(0, nation.treasury?.balance ?? 0));
  const sharesOf = (values: Map<NationId, number>) => {
    const sum = active.reduce((acc, nation) => acc + (values.get(nation.id) ?? 0), 0);
    return new Map(active.map((nation) => [nation.id, sum > 0 ? (values.get(nation.id) ?? 0) / sum : 0] as const));
  };
  history.samples.push({ fastTick: tick, shares: new Map(active.map((nation) => [nation.id, nation.macroRegionIds.length / total])),
    populationShares: sharesOf(populations), wealthShares: sharesOf(cash) });
  if (history.samples.length > POWER_SAMPLE_LIMIT) history.samples.splice(0, history.samples.length - POWER_SAMPLE_LIMIT);
  history.lastTick = tick;
  return true;
}

/** One nation's share across every sample. */
export interface PowerSeries {
  nationId: NationId;
  /** Share at each sample; 0 where the nation did not exist. */
  shares: number[];
  /** Highest share reached. */
  peak: number;
}

/**
 * Picks the nations that reached the highest share and lists their share per sample.
 *
 * @param history History to read.
 * @param limit Maximum number of series.
 * @param metric Which share to chart; land by default.
 * @returns Series sorted by peak share, largest first.
 */
export function getPowerSeries(history: PowerHistory, limit: number, metric: PowerMetric = "land"): PowerSeries[] {
  const pick = (sample: PowerSample) => (metric === "population" ? sample.populationShares : metric === "wealth" ? sample.wealthShares : sample.shares) ?? sample.shares;
  const ids = new Set<NationId>();
  for (const sample of history.samples) for (const id of pick(sample).keys()) ids.add(id);
  return [...ids]
    .map((nationId) => {
      const shares = history.samples.map((sample) => pick(sample).get(nationId) ?? 0);
      return { nationId, shares, peak: Math.max(0, ...shares) };
    })
    .sort((a, b) => b.peak - a.peak)
    .slice(0, Math.max(0, limit));
}
