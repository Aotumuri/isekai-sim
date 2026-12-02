import assert from "node:assert/strict";
import test from "node:test";
import { AUTO_PACE_MAX_INDEX, AUTO_PACE_NEWS_INDEX, AUTO_PACE_QUIET_STEP_TICKS, chooseAutoPaceIndex } from "../../src/sim/auto-pace";

test("a headline drops the speed to the news index", () => {
  assert.equal(chooseAutoPaceIndex({ currentIndex: 6, hasNewHeadline: true, quietTicks: 0 }), AUTO_PACE_NEWS_INDEX);
});

test("quiet periods raise speed one step at a time up to the limit", () => {
  assert.equal(chooseAutoPaceIndex({ currentIndex: 2, hasNewHeadline: false, quietTicks: AUTO_PACE_QUIET_STEP_TICKS }), 3);
  assert.equal(chooseAutoPaceIndex({ currentIndex: 2, hasNewHeadline: false, quietTicks: AUTO_PACE_QUIET_STEP_TICKS - 1 }), 2);
  assert.equal(chooseAutoPaceIndex({ currentIndex: AUTO_PACE_MAX_INDEX, hasNewHeadline: false, quietTicks: 10_000 }), AUTO_PACE_MAX_INDEX);
});
