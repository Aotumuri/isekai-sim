// Verifies relics: a fallen capital's relics pass to its conqueror and can be captured onward.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { captureRelics, getHeldRelics, RELIC_CASH, updateRelicReturns, giveRelicDowry } from "../../src/sim/relics";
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

test("a friendly holder eventually returns a relic, an unfriendly one never does", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const origin = world.nations.find((nation) => getHeldRelics(world, nation.id).includes(nation.id))!;
  const holder = world.nations.find((nation) => nation.id !== origin.id)!;
  captureRelics(world, origin.id, holder.id);
  const relation = getRelation(world, origin.id, holder.id);
  relation.opinion = -30;
  const grievance = relation.grievance;
  for (let year = 1; year <= 100; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRelicReturns(world); }
  assert(relation.grievance > grievance, "an unreturned relic breeds grievance");
  assert(getHeldRelics(world, holder.id).includes(origin.id));
  relation.opinion = 50;
  for (let year = 101; year <= 400 && !world.relicReturnCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRelicReturns(world); }
  assert(getHeldRelics(world, origin.id).includes(origin.id));
  assert((world.events ?? []).some((event) => event.message.startsWith("Relic returned: ")));
});

test("a royal marriage can carry a relic as dowry", () => {
  const world = createSeededWorld({ quick: true });
  const giver = world.nations.find((nation) => getHeldRelics(world, nation.id).length > 0)!;
  const receiver = world.nations.find((nation) => nation.id !== giver.id)!;
  let given = false;
  for (let slot = 1; slot <= 300 && !given; slot++) { world.time.slowTick = slot; given = giveRelicDowry(world, giver.id, receiver.id); }
  assert(given, "a dowry should be given for some marriage");
  assert(getHeldRelics(world, receiver.id).length > 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Relic dowry: ")));
});
