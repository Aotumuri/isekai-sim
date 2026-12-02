// Tracks all-time records of a world (largest power, longest war, counts) for observation displays.
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A record held by one nation. */
export interface PowerRecord {
  nationId: NationId;
  name: string;
  /** Land share from 0 to 1. */
  share: number;
  fastTick: number;
}

/** The longest war seen so far. */
export interface WarRecord {
  aggressorName: string;
  defenderName: string;
  days: number;
  /** True while the war is still being fought. */
  ongoing: boolean;
}

/** Mutable record book kept outside WorldState. */
export interface RecordBook {
  greatestPower: PowerRecord | null;
  longestWar: WarRecord | null;
  mostNations: { count: number; fastTick: number } | null;
  warsDeclared: number;
  nationsFallen: number;
  knownWarIds: Set<string>;
  activeNationIds: Set<NationId> | null;
}

/**
 * Creates an empty record book.
 *
 * @returns A book without records.
 */
export function createRecordBook(): RecordBook {
  return { greatestPower: null, longestWar: null, mostNations: null, warsDeclared: 0, nationsFallen: 0, knownWarIds: new Set(), activeNationIds: null };
}

/**
 * Updates the record book from the current world state.
 *
 * @param world World to read.
 * @param book Record book to update.
 * @returns True when any displayed value changed.
 */
export function observeRecords(world: WorldState, book: RecordBook): boolean {
  let changed = false;
  const active = world.nations.filter(isNationActive);
  const activeIds = new Set(active.map((nation) => nation.id));
  const total = active.reduce((sum, nation) => sum + nation.macroRegionIds.length, 0);
  const baseline = book.activeNationIds === null;
  if (book.activeNationIds) for (const id of book.activeNationIds) if (!activeIds.has(id)) { book.nationsFallen += 1; changed = true; }
  book.activeNationIds = activeIds;
  if (total) {
    const top = active.reduce((best, nation) => nation.macroRegionIds.length > best.macroRegionIds.length ? nation : best);
    const share = top.macroRegionIds.length / total;
    if (!book.greatestPower || share > book.greatestPower.share + 1e-9) {
      book.greatestPower = { nationId: top.id, name: getNationName(world, top.id, "short"), share, fastTick: world.time.fastTick };
      changed = true;
    }
  }
  if (!book.mostNations || active.length > book.mostNations.count) { book.mostNations = { count: active.length, fastTick: world.time.fastTick }; changed = true; }
  for (const war of world.wars) {
    if (war.isTest) continue;
    const id = String(war.id);
    if (!book.knownWarIds.has(id)) {
      book.knownWarIds.add(id);
      if (!baseline) { book.warsDeclared += 1; changed = true; }
    }
    const days = Math.max(0, world.time.fastTick - war.startedAtFastTick);
    if (!book.longestWar || days > book.longestWar.days) {
      book.longestWar = { aggressorName: getNationName(world, war.aggressorId, "short"), defenderName: getNationName(world, war.defenderId, "short"), days, ongoing: true };
      changed = true;
    }
  }
  // A record war is ongoing only while some war has reached that duration.
  if (book.longestWar?.ongoing && !world.wars.some((war) => !war.isTest && world.time.fastTick - war.startedAtFastTick >= book.longestWar!.days)) {
    book.longestWar.ongoing = false;
    changed = true;
  }
  return changed;
}
