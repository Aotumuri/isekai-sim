// Measures how wars play out in a default world: idle alliance wars, decisive wars, eliminations and amphibious landings.
import assert from "node:assert/strict";
import { createDefaultWorldConfig, type WorldMapPreset } from "../../src/data/world-config";
import { createWorld } from "../../src/sim/create-world";
import { stepSimulationDay } from "../../src/sim/update";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import type { WarState } from "../../src/sim/war-state";
import type { WorldState } from "../../src/sim/world-state";
import type { NationId } from "../../src/worldgen/nation";

/** Causes that pull a nation into someone else's quarrel. */
const CALLED_CAUSES = new Set(["faction-obligation", "defensive-alliance", "allied-request"]);

/** One war followed from its first sighting to its end. */
interface WarRecord {
  id: string;
  cause: string;
  called: boolean;
  parentId: string | null;
  adjacent: boolean;
  startDay: number;
  endDay: number | null;
  maxOccupied: number;
}

/** One nation that lost its last province. */
interface EliminationRecord {
  name: string;
  day: number;
  peakProvinces: number;
}

const [rawPreset = "japan-scale", rawSeed = "822748319796", rawYears = "15"] = process.argv.slice(2);
assert(rawPreset === "japan-scale" || rawPreset === "world-map", "Usage: WarExperience.ts japan-scale|world-map SEED YEARS");
const preset: WorldMapPreset = rawPreset;
const seed = Number(rawSeed);
const years = Number(rawYears);
assert(Number.isSafeInteger(seed) && years > 0);

const world = quietly(() => createWorld({ ...createDefaultWorldConfig(preset), seed }));
const wars = new Map<string, WarRecord>();
const eliminations: EliminationRecord[] = [];
const peakProvinces = new Map<NationId, number>();
const startedAt = Date.now();

quietly(() => {
  for (let day = 0; day < years * 365; day++) {
    stepSimulationDay(world);
    observeNations(world, day);
    if (day % 10 === 0) observeWars(world, day);
  }
});
observeWars(world, years * 365);
report();

/** Records the peak size of every nation and the day it disappears. */
function observeNations(state: WorldState, day: number): void {
  for (const nation of state.nations) {
    const provinces = nation.macroRegionIds.length;
    const peak = peakProvinces.get(nation.id) ?? 0;
    if (provinces > peak) peakProvinces.set(nation.id, provinces);
    if (provinces === 0 && peak > 0 && !eliminations.some((item) => item.name === nation.name)) {
      eliminations.push({ name: nation.name ?? nation.id, day, peakProvinces: peak });
    }
  }
}

/** Opens, updates and closes war records from the current war list. */
function observeWars(state: WorldState, day: number): void {
  const adjacent = new Set(getAdjacentNationPairs(state).map(([a, b]) => pairKey(a, b)));
  const owners = getOwnerByMesoId(state);
  const live = new Set<string>();
  for (const war of state.wars) {
    if (war.isTest) continue;
    live.add(war.id);
    const record = wars.get(war.id) ?? openRecord(war, day, adjacent);
    wars.set(war.id, record);
    record.maxOccupied = Math.max(record.maxOccupied, countOccupied(state, owners, war));
  }
  for (const record of wars.values()) if (record.endDay === null && !live.has(record.id)) record.endDay = day;
}

/** Creates the record of a newly seen war. */
function openRecord(war: WarState, day: number, adjacent: Set<string>): WarRecord {
  const cause = war.cause ?? "unknown";
  return {
    id: war.id, cause, called: CALLED_CAUSES.has(cause), parentId: war.parentWarId ?? null,
    adjacent: adjacent.has(pairKey(war.nationAId, war.nationBId)), startDay: day, endDay: null, maxOccupied: 0,
  };
}

/** Counts districts either side of the war holds inside the other's land. */
function countOccupied(state: WorldState, owners: Map<string, NationId>, war: WarState): number {
  let count = 0;
  for (const [mesoId, controller] of state.occupation.mesoById) {
    const owner = owners.get(mesoId);
    if ((controller === war.nationAId && owner === war.nationBId) || (controller === war.nationBId && owner === war.nationAId)) count++;
  }
  return count;
}

/** Prints the summary of the run. */
function report(): void {
  const all = [...wars.values()];
  const idle = all.filter((war) => war.maxOccupied === 0);
  const decisive = all.filter((war) => war.maxOccupied >= 10);
  const called = all.filter((war) => war.called);
  const outlived = called.filter((war) => {
    const parent = war.parentId ? wars.get(war.parentId) : undefined;
    return parent?.endDay !== null && parent?.endDay !== undefined && (war.endDay ?? Infinity) > parent.endDay + 30;
  });
  const duration = (war: WarRecord) => (war.endDay ?? years * 365) - war.startDay;
  const amphibious = world.amphibiousOperations;
  const surrender = world.surrenderOutcomes ?? { partitions: 0, cessions: 0, vassalizations: 0 };
  console.log(`War experience: ${preset} seed ${seed}, ${years} years, ${world.nations.length} nations, ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  console.table({
    wars: all.length,
    calledWars: called.length,
    calledWithParent: called.filter((war) => war.parentId).length,
    calledOutlivingParent: outlived.length,
    idleWars: idle.length,
    idleNonAdjacentWars: idle.filter((war) => !war.adjacent).length,
    decisiveWars: decisive.length,
    medianWarDays: median(all.map(duration)),
    longestWarDays: Math.max(0, ...all.map(duration)),
    eliminations: eliminations.length,
    surrenderPartitions: surrender.partitions,
    surrenderCessions: surrender.cessions,
    surrenderVassalizations: surrender.vassalizations,
    landingOpportunities: amphibious.opportunities,
    landingsLaunched: amphibious.launchedOperations,
    beachheadsWon: amphibious.successfulBeachheads,
    beachheadsLost: amphibious.failedBeachheads,
    landingDemandsExpired: amphibious.capabilityDemandsExpired,
    windowRejections: amphibious.launchRejections.length,
    bridgeheadRegionsCaptured: amphibious.bridgeheadRegionsCaptured,
  });
  for (const item of eliminations) console.log(`eliminated day ${item.day}: ${item.name} (peak ${item.peakProvinces} provinces)`);
}

/** Runs an operation with the simulation's console chatter silenced. */
function quietly<T>(operation: () => T): T {
  const saved = [console.log, console.info, console.warn] as const;
  console.log = console.info = console.warn = () => undefined;
  try {
    return operation();
  } finally {
    [console.log, console.info, console.warn] = saved;
  }
}

/** Orders a pair of nation ids into one key. */
function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Returns the median of a list, or 0 when empty. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
