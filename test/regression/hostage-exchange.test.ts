// Verifies that some peace treaties are sealed by hostages that raise trust and opinion.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { exchangeHostages, HOSTAGE_OPINION, HOSTAGE_TRUST } from "../../src/sim/diplomatic-peace";
import { createSeededWorld } from "../helpers/seeded-world";

test("a share of peace treaties are sealed by a hostage exchange that builds trust", () => {
  const world = createSeededWorld({ quick: true });
  const [a, b] = world.nations;
  const relation = getRelation(world, a!.id, b!.id);
  relation.trust = 10; relation.opinion = 0;
  let sealed = 0;
  for (let salt = 0; salt < 200; salt++) {
    relation.trust = 10; relation.opinion = 0;
    const trust = relation.trust, opinion = relation.opinion;
    exchangeHostages(world, a!.id, b!.id, salt);
    if (relation.trust !== trust) { sealed++; assert.equal(relation.trust, Math.min(100, trust + HOSTAGE_TRUST)); assert.equal(relation.opinion, Math.min(100, opinion + HOSTAGE_OPINION)); }
  }
  assert(sealed > 40 && sealed < 120);
  assert((world.events ?? []).some((event) => event.message.startsWith("Hostage exchange: ")));
});
