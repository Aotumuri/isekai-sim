// Verifies that routine same-year headlines fold into one row while major or distinct ones stay separate.
import assert from "node:assert/strict";
import test from "node:test";
import type { ChronicleEntry } from "../../src/sim/chronicle";
import { mergeChronicleEntries } from "../../src/sim/chronicle-merge";

function entry(kind: ChronicleEntry["kind"], fastTick: number): ChronicleEntry {
  return { kind, fastTick, text: kind, nationIds: [], names: [] };
}

test("same-kind routine headlines of one year fold into the newest row", () => {
  const rows = mergeChronicleEntries([entry("drought", 300), entry("drought", 200), entry("drought", 100), entry("drought", 400 + 365)].reverse(), 365);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.folded, 0);
  assert.equal(rows[1]!.folded, 2);
});

test("major headlines are never merged", () => {
  const rows = mergeChronicleEntries([entry("war-declared", 5), entry("war-declared", 4), entry("capital-fell", 3)], 365);
  assert.equal(rows.length, 3);
  assert(rows.every((row) => row.folded === 0));
});
