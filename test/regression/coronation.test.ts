// Verifies coronation envoys: only friendly, peaceful nations attend and they warm relations.
import assert from "node:assert/strict";
import test from "node:test";
import { CORONATION_MAX_GUESTS, CORONATION_OPINION_GAIN, holdCoronation } from "../../src/sim/coronation";
import { getRelation } from "../../src/sim/diplomacy";
import { createSeededWorld } from "../helpers/seeded-world";

test("friendly nations send envoys, up to the guest limit, and hostile ones stay away", () => {
  const world = createSeededWorld({ quick: true });
  world.wars.length = 0;
  const [host, ...others] = world.nations;
  assert(others.length >= 3);
  for (const [index, other] of others.entries()) getRelation(world, other.id, host!.id).opinion = index === 0 ? -50 : 40 + index;
  const before = others.map((other) => getRelation(world, other.id, host!.id).opinion);
  const guests = holdCoronation(world, host!);
  assert(guests.length > 0 && guests.length <= CORONATION_MAX_GUESTS);
  assert(!guests.includes(others[0]!.id));
  assert.equal(getRelation(world, others[0]!.id, host!.id).opinion, before[0]);
  for (const id of guests) {
    const index = others.findIndex((other) => other.id === id);
    assert.equal(getRelation(world, id, host!.id).opinion, before[index]! + CORONATION_OPINION_GAIN);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Coronation: ")));
});
