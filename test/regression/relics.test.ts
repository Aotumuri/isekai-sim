// Verifies relics: a fallen capital's relics pass to its conqueror and can be captured onward.
import assert from "node:assert/strict";
import test from "node:test";
import { captureRelics, getHeldRelics, RELIC_CASH } from "../../src/sim/relics";
import { createSeededWorld } from "../helpers/seeded-world";

test("relics change hands with fallen capitals", () => {
  const world = createSeededWorld({ quick: true });
  const origin = world.nations.find((nation) => getHeldRelics(world, nation.id).includes(nation.id));
  assert(origin, "some nation should start with a relic");
  const conqueror = world.nations.find((nation) => nation.id !== origin.id)!;
  const cash = conqueror.treasury!.balance;
  assert(captureRelics(world, origin.id, conqueror.id) >= 1);
  assert(getHeldRelics(world, conqueror.id).includes(origin.id));
  assert(!getHeldRelics(world, origin.id).includes(origin.id));
  assert(conqueror.treasury!.balance >= cash + RELIC_CASH);
  assert((world.events ?? []).some((event) => event.message.startsWith("Relic captured: ")));
  const third = world.nations.find((nation) => nation.id !== origin.id && nation.id !== conqueror.id)!;
  captureRelics(world, conqueror.id, third.id);
  assert(getHeldRelics(world, third.id).includes(origin.id));
  assert.equal(captureRelics(world, third.id, third.id), 0);
});
