// Remembers recent epidemics and refugee flows so the map can show where sickness and migration are moving.
import { fastTicksToDays } from "./time";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** An epidemic that struck a nation. */
export interface Epidemic {
  nationId: NationId;
  tick: number;
}

/** A refugee flow between two neighboring districts. */
export interface RefugeeFlow {
  fromId: MesoRegionId;
  toId: MesoRegionId;
  amount: number;
  tick: number;
}

/** In-world days an epidemic stays visible, and a refugee flow stays drawn. */
export const EPIDEMIC_VISIBLE_DAYS = 240;
export const FLOW_VISIBLE_DAYS = 100;

/** Most refugee flows kept from one migration round. */
export const MAX_FLOWS = 12;

/**
 * Records an epidemic in a nation.
 *
 * @param world World to update.
 * @param nationId Nation struck.
 */
export function recordEpidemic(world: WorldState, nationId: NationId): void {
  const epidemics = world.epidemics ??= [];
  epidemics.push({ nationId, tick: world.time.fastTick });
  if (epidemics.length > 20) epidemics.splice(0, epidemics.length - 20);
}

/**
 * Keeps the strongest refugee flows of one migration round.
 *
 * @param world World to update.
 * @param flows Every cross-border refugee flow of the round.
 */
export function recordRefugeeFlows(world: WorldState, flows: readonly Omit<RefugeeFlow, "tick">[]): void {
  world.refugeeFlows = [...flows].sort((a, b) => b.amount - a.amount).slice(0, MAX_FLOWS).map((flow) => ({ ...flow, tick: world.time.fastTick }));
}

/**
 * Lists epidemics still visible, each with how faded it is.
 *
 * @param world World to read.
 * @returns Epidemics with an age from 0 (new) to 1 (fading out).
 */
export function getVisibleEpidemics(world: WorldState): { epidemic: Epidemic; age: number }[] {
  return (world.epidemics ?? []).map((epidemic) => ({ epidemic, age: fastTicksToDays(world.time.fastTick - epidemic.tick) / EPIDEMIC_VISIBLE_DAYS }))
    .filter(({ age }) => age >= 0 && age <= 1);
}

/**
 * Lists refugee flows still drawn, each with how faded it is.
 *
 * @param world World to read.
 * @returns Flows with an age from 0 (new) to 1 (fading out).
 */
export function getVisibleFlows(world: WorldState): { flow: RefugeeFlow; age: number }[] {
  return (world.refugeeFlows ?? []).map((flow) => ({ flow, age: fastTicksToDays(world.time.fastTick - flow.tick) / FLOW_VISIBLE_DAYS }))
    .filter(({ age }) => age >= 0 && age <= 1);
}

/** A short-lived mark on the map: a fire, raid, plague crossing, treaty, new free city, capital move, famine, coup, pilgrimage or resistance pledge. */
export interface EventMark {
  kind: "fire" | "raid" | "plague" | "treaty" | "freecity" | "move" | "famine" | "coup" | "pilgrim" | "resist" | "flood" | "quake";
  fromId: MesoRegionId;
  /** Target district of an arrow-like mark; unused for fires and free cities. */
  toId?: MesoRegionId;
  tick: number;
}

/** In-world days an event mark stays drawn (one year), and the most marks kept. */
export const MARK_VISIBLE_DAYS = 365;
export const MAX_MARKS = 60;

/**
 * Remembers an event mark for the map.
 *
 * @param world World to update.
 * @param mark The mark without its tick.
 */
export function recordEventMark(world: WorldState, mark: Omit<EventMark, "tick">): void {
  const marks = world.eventMarks ??= [];
  marks.push({ ...mark, tick: world.time.fastTick });
  if (marks.length > MAX_MARKS) marks.splice(0, marks.length - MAX_MARKS);
}

/**
 * Lists event marks still drawn, each with how faded it is.
 *
 * @param world World to read.
 * @returns Marks with an age from 0 (new) to 1 (fading out).
 */
export function getVisibleMarks(world: WorldState): { mark: EventMark; age: number }[] {
  return (world.eventMarks ?? []).map((mark) => ({ mark, age: fastTicksToDays(world.time.fastTick - mark.tick) / MARK_VISIBLE_DAYS }))
    .filter(({ age }) => age >= 0 && age <= 1);
}
