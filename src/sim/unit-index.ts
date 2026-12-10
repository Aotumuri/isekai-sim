// Provides a shared, read-only id index of world.units that is rebuilt only when the unit list changes.
import type { WorldState } from "./world-state";
import type { UnitId, UnitState } from "./unit";

const indexByWorld = new WeakMap<WorldState, { units: UnitState[]; length: number; counter: number; byId: Map<UnitId, UnitState> }>();

/**
 * Returns an id lookup over world.units shared by every caller until a unit is added or removed.
 *
 * Args:
 *   world: The world whose units are indexed.
 *
 * Returns:
 *   A read-only map from unit id to unit; do not retain it across ticks.
 */
export function getUnitIndex(world: WorldState): ReadonlyMap<UnitId, UnitState> {
  const cached = indexByWorld.get(world);
  if (cached && cached.units === world.units && cached.length === world.units.length && cached.counter === world.unitIdCounter) {
    return cached.byId;
  }
  const byId = new Map<UnitId, UnitState>();
  for (const unit of world.units) byId.set(unit.id, unit);
  indexByWorld.set(world, { units: world.units, length: world.units.length, counter: world.unitIdCounter, byId });
  return byId;
}
