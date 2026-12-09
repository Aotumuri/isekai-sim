// Verifies revenge vows: a heavy loss deepens the loser's grievance, a light one does not.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { swearRevengeVow, VOW_GRIEVANCE, VOW_MIN_DISTRICTS } from "../../src/sim/revenge-vows";
import { createSeededWorld } from "../helpers/seeded-world";

test("a heavy loss brings a revenge vow, a light one does not", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = world.nations;
  const relation = getRelation(world, a!.id, b!.id);
  relation.grievance = 10;
  assert.equal(swearRevengeVow(world, a!.id, b!.id, VOW_MIN_DISTRICTS - 1), false);
  assert.equal(relation.grievance, 10);
  assert.equal(swearRevengeVow(world, a!.id, b!.id, VOW_MIN_DISTRICTS), true);
  assert.equal(relation.grievance, 10 + VOW_GRIEVANCE);
  assert((world.events ?? []).some((event) => event.message.startsWith("Revenge vow: ")));
});
