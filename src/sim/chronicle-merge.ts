// Folds repetitive headlines of the same kind and year into one row, so routine events do not bury the big moments.
import type { ChronicleEntry, ChronicleEntryKind } from "./chronicle";

/** Kinds that routinely repeat within a year and are worth folding together. */
export const MERGEABLE_KINDS: ReadonlySet<ChronicleEntryKind> = new Set<ChronicleEntryKind>([
  "drought", "bumper-harvest", "locust-swarm", "epidemic", "earthquake", "eruption", "gold-rush", "golden-age",
  "breakthrough", "research-pact", "espionage", "tech-edge", "governorate-integrated", "federal-presidency", "recognition",
  "disaster-relief", "year-summary", "land-discovered",
]);

/** One displayed row: the newest entry of a group and how many same-kind entries were folded into it. */
export interface MergedChronicleEntry {
  entry: ChronicleEntry;
  /** Number of older entries of the same kind and year folded into this row. */
  folded: number;
}

/**
 * Merges mergeable entries that share a kind and an in-world year, keeping the newest as the row's text.
 *
 * @param entriesNewestFirst Entries ordered newest first.
 * @param ticksPerYear Fast ticks in one in-world year.
 * @returns Rows ordered newest first, each carrying how many older entries it absorbed.
 */
export function mergeChronicleEntries(entriesNewestFirst: readonly ChronicleEntry[], ticksPerYear: number): MergedChronicleEntry[] {
  const rows: MergedChronicleEntry[] = [];
  const byGroup = new Map<string, MergedChronicleEntry>();
  for (const entry of entriesNewestFirst) {
    if (!MERGEABLE_KINDS.has(entry.kind)) { rows.push({ entry, folded: 0 }); continue; }
    const key = `${entry.kind}|${Math.floor(entry.fastTick / ticksPerYear)}`;
    const existing = byGroup.get(key);
    if (existing) { existing.folded += 1; continue; }
    const row = { entry, folded: 0 };
    byGroup.set(key, row);
    rows.push(row);
  }
  return rows;
}
