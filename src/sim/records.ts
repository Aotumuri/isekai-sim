// Tracks all-time records of a world (largest power, longest war, counts) for observation displays.
import { fastTicksToDays } from "./time";
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { getHeldRelics } from "./relics";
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

/** The longest stretch of the world without any war. */
export interface PeaceRecord {
  days: number;
  /** True while the world is still at peace. */
  ongoing: boolean;
}

/** Mutable record book kept outside WorldState. */
export interface RecordBook {
  greatestPower: PowerRecord | null;
  longestWar: WarRecord | null;
  mostNations: { count: number; fastTick: number } | null;
  longestPeace: PeaceRecord | null;
  /** Active nation that has existed the longest since the observation began. */
  oldestNation: { nationId: NationId; name: string; days: number } | null;
  /** Fast tick at which each nation was first observed active. */
  firstSeenTick: Map<NationId, number>;
  /** Longest-standing alliance seen so far. */
  longestAlliance: { aName: string; bName: string; days: number; ongoing: boolean } | null;
  /** Fast tick at which each currently observed alliance was first seen, keyed by pair. */
  allianceSince: Map<string, number>;
  /** Nation that has held the most active treaties at once. */
  mostTreaties: { nationId: NationId; name: string; count: number } | null;
  /** Largest territorial transfer made in one negotiated peace. */
  biggestSpoils: { takerName: string; loserName: string; districts: number } | null;
  /** Settlement keys already considered for the spoils record. */
  seenSettlements: Set<string>;
  /** Most wars fought at the same time. */
  mostWars: { count: number; fastTick: number } | null;
  /** Highest total research level any nation has reached. */
  topResearch: { nationId: NationId; name: string; total: number } | null;
  /** Nation that has completed the most great wonders. */
  mostWonders: { nationId: NationId; name: string; count: number } | null;
  /** Nation that has held the most relics at once. */
  mostRelics: { nationId: NationId; name: string; count: number } | null;
  /** Fast tick at which the current world-wide peace began, or null during a war. */
  peaceSinceFastTick: number | null;
  warsDeclared: number;
  nationsFallen: number;
  knownWarIds: Set<string>;
  /** Wars fought so far by each pair of nations. */
  pairWars: Map<string, number>;
  /** The pair of nations that has fought the most wars against each other. */
  bitterestRivalry: { aName: string; bName: string; count: number } | null;
  activeNationIds: Set<NationId> | null;
}

/**
 * Creates an empty record book.
 *
 * @returns A book without records.
 */
export function createRecordBook(): RecordBook {
  return { greatestPower: null, longestWar: null, mostNations: null, longestPeace: null, topResearch: null, mostWonders: null, mostRelics: null, mostWars: null, mostTreaties: null, biggestSpoils: null, seenSettlements: new Set(), longestAlliance: null, allianceSince: new Map(), oldestNation: null, firstSeenTick: new Map(), peaceSinceFastTick: null, warsDeclared: 0, nationsFallen: 0, knownWarIds: new Set(), pairWars: new Map(), bitterestRivalry: null, activeNationIds: null };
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
    const id = `${war.id}@${war.startedAtFastTick}`;
    if (!book.knownWarIds.has(id)) {
      book.knownWarIds.add(id);
      if (!baseline) { book.warsDeclared += 1; changed = true; }
      const pairKey = [war.aggressorId, war.defenderId].sort().join("|");
      const pairCount = (book.pairWars.get(pairKey) ?? 0) + 1;
      book.pairWars.set(pairKey, pairCount);
      if (pairCount >= 2 && (!book.bitterestRivalry || pairCount > book.bitterestRivalry.count)) {
        book.bitterestRivalry = { aName: getNationName(world, war.aggressorId, "short"), bName: getNationName(world, war.defenderId, "short"), count: pairCount };
        changed = true;
      }
    }
    const days = Math.max(0, world.time.fastTick - war.startedAtFastTick);
    if (!book.longestWar || days > book.longestWar.days) {
      book.longestWar = { aggressorName: getNationName(world, war.aggressorId, "short"), defenderName: getNationName(world, war.defenderId, "short"), days, ongoing: true };
      changed = true;
    }
  }
  changed = observePeace(world, book) || changed;
  changed = observeAlliances(world, book) || changed;
  changed = observeTreatyCounts(world, book) || changed;
  changed = observeSpoils(world, book) || changed;
  const concurrentWars = world.wars.filter((war) => !war.isTest).length;
  if (concurrentWars > 1 && (!book.mostWars || concurrentWars > book.mostWars.count)) {
    book.mostWars = { count: concurrentWars, fastTick: world.time.fastTick };
    changed = true;
  }
  for (const id of activeIds) if (!book.firstSeenTick.has(id)) book.firstSeenTick.set(id, world.time.fastTick);
  let oldest: NationId | null = null;
  for (const id of activeIds) if (oldest === null || book.firstSeenTick.get(id)! < book.firstSeenTick.get(oldest)!) oldest = id;
  if (oldest !== null) {
    const days = Math.floor(fastTicksToDays(world.time.fastTick - book.firstSeenTick.get(oldest)!));
    if (book.oldestNation?.nationId !== oldest || book.oldestNation.days !== days) {
      book.oldestNation = { nationId: oldest, name: getNationName(world, oldest, "short"), days };
      changed = true;
    }
  }
  for (const nation of active) {
    const levels = world.research?.byNationId.get(nation.id)?.levels;
    const total = levels ? Object.values(levels).reduce((sum, level) => sum + level, 0) : 0;
    if (total > 0 && (!book.topResearch || total > book.topResearch.total)) {
      book.topResearch = { nationId: nation.id, name: getNationName(world, nation.id, "short"), total };
      changed = true;
    }
  }
  for (const nation of active) {
    const count = nation.wonders?.length ?? 0;
    if (count > 0 && (!book.mostWonders || count > book.mostWonders.count)) {
      book.mostWonders = { nationId: nation.id, name: getNationName(world, nation.id, "short"), count };
      changed = true;
    }
  }
  for (const nation of active) {
    const count = getHeldRelics(world, nation.id).length;
    if (count > 0 && (!book.mostRelics || count > book.mostRelics.count)) {
      book.mostRelics = { nationId: nation.id, name: getNationName(world, nation.id, "short"), count };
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

/**
 * Tracks the longest world-wide stretch without any war.
 *
 * @param world World to read.
 * @param book Record book to update.
 * @returns True when the displayed peace record changed.
 */
function observePeace(world: WorldState, book: RecordBook): boolean {
  const atWar = world.wars.some((war) => !war.isTest);
  if (atWar) {
    book.peaceSinceFastTick = null;
    if (book.longestPeace?.ongoing) { book.longestPeace.ongoing = false; return true; }
    return false;
  }
  book.peaceSinceFastTick ??= world.time.fastTick;
  const days = Math.max(0, world.time.fastTick - book.peaceSinceFastTick);
  if (!book.longestPeace || days >= book.longestPeace.days) {
    const changed = !book.longestPeace || book.longestPeace.days !== days || !book.longestPeace.ongoing;
    book.longestPeace = { days, ongoing: true };
    return changed;
  }
  return false;
}

/**
 * Tracks the longest-standing alliance by following each active alliance pair.
 *
 * @param world World to read.
 * @param book Record book to update.
 * @returns True when the displayed alliance record changed.
 */
function observeAlliances(world: WorldState, book: RecordBook): boolean {
  let changed = false;
  const now = world.time.fastTick;
  const live = new Map<string, [NationId, NationId]>();
  for (const [key, relation] of world.diplomacy?.relations ?? []) {
    if (relation.treaties.some((treaty) => treaty.type === "alliance" && treaty.expiresAtSlowTick > world.time.slowTick)) live.set(key, [relation.nationAId, relation.nationBId]);
  }
  for (const key of [...book.allianceSince.keys()]) if (!live.has(key)) book.allianceSince.delete(key);
  let best: { key: string; days: number } | null = null;
  for (const key of live.keys()) {
    if (!book.allianceSince.has(key)) book.allianceSince.set(key, now);
    const days = Math.floor(fastTicksToDays(now - book.allianceSince.get(key)!));
    if (!best || days > best.days) best = { key, days };
  }
  if (best && best.days > 0 && (!book.longestAlliance || best.days >= book.longestAlliance.days)) {
    const [a, b] = live.get(best.key)!;
    const next = { aName: getNationName(world, a, "short"), bName: getNationName(world, b, "short"), days: best.days, ongoing: true };
    const previous = book.longestAlliance;
    if (!previous || previous.days !== next.days || previous.aName !== next.aName || previous.bName !== next.bName || !previous.ongoing) changed = true;
    book.longestAlliance = next;
  } else if (book.longestAlliance?.ongoing && (!best || book.longestAlliance.days > best.days)) {
    // The record holder is only ongoing while a live alliance matches its length.
    book.longestAlliance.ongoing = false;
    changed = true;
  }
  return changed;
}

/**
 * Tracks the nation holding the most active non-truce treaties at once.
 *
 * @param world World to read.
 * @param book Record book to update.
 * @returns True when the displayed record changed.
 */
function observeTreatyCounts(world: WorldState, book: RecordBook): boolean {
  const counts = new Map<NationId, number>();
  for (const relation of world.diplomacy?.relations.values() ?? []) {
    const active = relation.treaties.filter((treaty) => treaty.type !== "truce" && treaty.expiresAtSlowTick > world.time.slowTick).length;
    if (!active) continue;
    for (const id of [relation.nationAId, relation.nationBId]) counts.set(id, (counts.get(id) ?? 0) + active);
  }
  let top: [NationId, number] | null = null;
  for (const entry of counts) if (!top || entry[1] > top[1]) top = entry;
  if (!top || top[1] < 2 || (book.mostTreaties && top[1] <= book.mostTreaties.count)) return false;
  book.mostTreaties = { nationId: top[0], name: getNationName(world, top[0], "short"), count: top[1] };
  return true;
}

function observeSpoils(world: WorldState, book: RecordBook): boolean {
  let changed = false;
  for (const settlement of world.warNegotiations?.settlements ?? []) {
    const key = `${settlement.proposerId}:${settlement.a}:${settlement.b}:${settlement.atSlowTick}`;
    if (book.seenSettlements.has(key)) continue;
    book.seenSettlements.add(key);
    const districts = settlement.terms.demandedRegionIds.length;
    if (districts < 1 || (book.biggestSpoils && districts <= book.biggestSpoils.districts)) continue;
    const loserId = settlement.a === settlement.proposerId ? settlement.b : settlement.a;
    book.biggestSpoils = { takerName: getNationName(world, settlement.proposerId, "short"), loserName: getNationName(world, loserId, "short"), districts };
    changed = true;
  }
  return changed;
}
