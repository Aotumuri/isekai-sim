// Verifies that the in-world year is split into four equal seasons.
import assert from "node:assert/strict";
import test from "node:test";
import { getSeason } from "../../src/sim/seasons";

test("each quarter of the year is one season and the year repeats", () => {
  assert.equal(getSeason(0), "spring");
  assert.equal(getSeason(100), "summer");
  assert.equal(getSeason(200), "autumn");
  assert.equal(getSeason(300), "winter");
  assert.equal(getSeason(365 + 10), "spring");
});
