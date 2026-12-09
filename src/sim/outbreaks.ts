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
