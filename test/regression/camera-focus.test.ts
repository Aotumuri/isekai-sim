// Verifies the camera focus geometry used by auto-follow.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { computeFocusTransform, getNationBounds } from "../../src/render/view/camera-focus";

test("nation bounds cover the nation's districts and are null without land", () => {
  const world = createSocietyWorld();
  const nation = world.nations[0]!;
  const bounds = getNationBounds(world, nation.id);
  assert.ok(bounds && bounds.maxX >= bounds.minX && bounds.maxY >= bounds.minY);
  assert.equal(getNationBounds(world, "nation-missing" as typeof nation.id), null);
});

test("the focus transform centers the box and clamps the scale", () => {
  const bounds = { minX: 100, minY: 100, maxX: 200, maxY: 200 };
  const result = computeFocusTransform(bounds, { width: 1000, height: 600 }, 0.5);
  assert.ok(result.scale <= 2.5 && result.scale >= 0.5);
  assert.ok(Math.abs(150 * result.scale + result.x - 625) < 1e-6);
  const huge = computeFocusTransform({ minX: 0, minY: 0, maxX: 100000, maxY: 100000 }, { width: 1000, height: 600 }, 0.5);
  assert.equal(huge.scale, 0.5);
});
