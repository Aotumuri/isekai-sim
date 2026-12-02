// Verifies the importance tiers that dim routine headlines and highlight banner-worthy ones.
import assert from "node:assert/strict";
import test from "node:test";
import { MAJOR_KINDS } from "../../src/app/chronicle-panel";
import { getChronicleTier, MINOR_KINDS } from "../../src/app/chronicle-tiers";
import { CHRONICLE_KINDS } from "../../src/sim/chronicle";

test("banner kinds are tier 3, routine weather tier 1, and everything else tier 2", () => {
  assert.equal(getChronicleTier("war-declared", MAJOR_KINDS), 3);
  assert.equal(getChronicleTier("drought", MAJOR_KINDS), 1);
  assert.equal(getChronicleTier("peace-signed", MAJOR_KINDS), 2);
});

test("no kind is both major and minor", () => {
  for (const kind of CHRONICLE_KINDS) assert(!(MAJOR_KINDS.has(kind) && MINOR_KINDS.has(kind)), kind);
  assert.equal(getChronicleTier("wonder-built", MAJOR_KINDS), 3);
});
