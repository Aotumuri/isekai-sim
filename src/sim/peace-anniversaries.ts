// Peace anniversaries: thirty years after the last war between two nations, if they now like each other, they celebrate their lasting peace and grow closer.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Years since the pair's latest war that make the anniversary. */
export const ANNIVERSARY_YEARS = 30;

/** Opinion the pair needs to celebrate, and the opinion it gains. */
export const ANNIVERSARY_MIN_OPINION = 20;
export const ANNIVERSARY_OPINION = 6;

/**
 * Once a year celebrates pairs whose last war ended exactly thirty years ago.
 *
 * @param world World to update.
 */
export function updatePeaceAnniversaries(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.anniversaryYear === year) return;
  world.anniversaryYear = year;
  for (const [key, years] of [...world.rivalries?.warYears ?? []].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (!years.length || year - Math.max(...years) !== ANNIVERSARY_YEARS) continue;
    const [aId, bId] = key.split("|") as [NationId, NationId];
    const a = world.nations.find((nation) => nation.id === aId), b = world.nations.find((nation) => nation.id === bId);
    if (!a || !b || !isNationActive(a) || !isNationActive(b)) continue;
    if (world.wars.some((war) => (war.nationAId === aId && war.nationBId === bId) || (war.nationAId === bId && war.nationBId === aId))) continue;
    const relation = getRelation(world, aId, bId);
    if (relation.opinion < ANNIVERSARY_MIN_OPINION) continue;
    relation.opinion = Math.min(100, relation.opinion + ANNIVERSARY_OPINION);
    world.anniversaryCount = (world.anniversaryCount ?? 0) + 1;
    recordEventMark(world, { kind: "treaty", fromId: a.capitalMesoId, toId: b.capitalMesoId });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [aId, bId],
      message: `Peace anniversary: ${getNationName(world, aId)} and ${getNationName(world, bId)} mark thirty years without war.` });
  }
}
