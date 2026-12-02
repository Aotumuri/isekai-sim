// Verifies that colliding nation labels yield to the higher-priority one while separate labels stay visible.
import assert from "node:assert/strict";
import test from "node:test";
import type { Text } from "pixi.js";
import { hideOverlappingLabels } from "../../src/render/player-map";

function fakeLabel(x: number, y: number, width = 60, height = 16): Text {
  return { x, y, width, height, visible: true } as unknown as Text;
}

test("the lower-priority of two overlapping labels is hidden", () => {
  const big = fakeLabel(100, 100), small = fakeLabel(110, 105), far = fakeLabel(400, 400);
  hideOverlappingLabels([small, big, far], new Map([[big, 10], [small, 1], [far, 1]]));
  assert.equal(big.visible, true);
  assert.equal(small.visible, false);
  assert.equal(far.visible, true);
});
