// Verifies secret pacts: signing against a shared rival, honouring in war and leaking in peace.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { startDiplomaticWar } from "../../src/sim/diplomatic-crises";
import { updateSecretPacts } from "../../src/sim/secret-pacts";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { findWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const [a, b, target] = world.nations;
  return { world, a: a!, b: b!, target: target! };
}

function atYear(world: ReturnType<typeof scene>["world"], year: number): void {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36 + 27;
}

test("a pact signs between friends who share a rival", () => {
  const { world, a, b, target } = scene();
  for (const other of world.nations) for (const third of world.nations) if (other !== third) getRelation(world, other.id, third.id).opinion = 0;
  getRelation(world, a.id, b.id).opinion = 50;
  getRelation(world, a.id, target.id).opinion = -50;
  getRelation(world, b.id, target.id).opinion = -50;
  for (let year = 1; year < 200 && !world.secretPacts?.length; year++) { atYear(world, year); updateSecretPacts(world); }
  assert(world.secretPacts?.length);
  assert((world.events ?? []).every((event) => !event.message.startsWith("Secret pact")));
});

test("a party joins its partner's war on the target and the pact is revealed", () => {
  const { world, a, b, target } = scene();
  world.secretPacts = [{ partyIds: [a.id, b.id], targetId: target.id, signedYear: 1 }];
  assert(startDiplomaticWar(world, a.id, target.id, "allied-request"));
  atYear(world, 2);
  updateSecretPacts(world);
  assert.equal(findWar(world.wars, b.id, target.id)?.callDepth, 1);
  assert.equal(world.secretPacts.length, 0);
  assert(world.events?.some((event) => event.message.startsWith("Secret pact revealed:")));
});

test("a pact in peacetime eventually leaks and sours the target's opinion", () => {
  const { world, a, b, target } = scene();
  world.secretPacts = [{ partyIds: [a.id, b.id], targetId: target.id, signedYear: 1 }];
  const before = getRelation(world, a.id, target.id).opinion;
  for (let year = 2; year < 20 && world.secretPacts.length; year++) { atYear(world, year); updateSecretPacts(world); }
  assert.equal(world.secretPacts.length, 0);
  assert(getRelation(world, a.id, target.id).opinion < before);
});
