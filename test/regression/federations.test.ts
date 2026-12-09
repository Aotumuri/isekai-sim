// Verifies that close, long-standing factions federate, bond and can lose strained members.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { getFactionState, type Faction } from "../../src/sim/factions";
import { FEDERATION_BOND_FLOOR, FEDERATION_MIN_AGE, isFederation, updateFederations } from "../../src/sim/federations";
import { dissolveFederalUnion, getFederalState, isConfederation } from "../../src/sim/federal-union";
import { createDoctrineCharacter } from "../../src/sim/nation-character";
import { getGovernmentForm } from "../../src/sim/government-forms";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = world.nations;
  const state = getFactionState(world);
  const faction: Faction = { id: "faction-0", name: "Test League", founderId: a!.id, leaderId: a!.id, memberIds: [a!.id, b!.id],
    charter: { allowedIdeologyIds: [], defensiveObligation: "voluntary", offensiveObligation: "none", considerPersonality: false }, createdAtSlowTick: 0 };
  state.factions.push(faction);
  state.factionByNationId.set(a!.id, faction);
  state.factionByNationId.set(b!.id, faction);
  const relation = getRelation(world, a!.id, b!.id);
  relation.opinion = 80; relation.trust = 80;
  return { world, faction, a: a!, b: b! };
}

function review(world: ReturnType<typeof scene>["world"], tick: number) {
  world.time.slowTick = tick - (tick % 36);
  updateFederations(world);
}

test("a young faction does not federate", () => {
  const { world, faction } = scene();
  review(world, FEDERATION_MIN_AGE - 36);
  assert.equal(isFederation(faction), false);
});

test("a close, old faction eventually federates and the members bond", () => {
  const { world, faction, a, b } = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 11; year < 80 && !isFederation(faction); year++) review(world, year * 36);
  assert(isFederation(faction));
  assert.match(faction.name, /Federation$/);
  assert.equal(getGovernmentForm(world, a), "federation");
  getRelation(world, a.id, b.id).opinion = 10;
  const tick = world.time.slowTick + 36;
  a.treasury!.balance = 0;
  review(world, tick);
  assert(getRelation(world, a.id, b.id).opinion >= FEDERATION_BOND_FLOOR);
  assert(a.treasury!.balance > 0);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "federation-formed" && entry.names.length === 2));
});

test("a strained member may secede and a two-member federation then dissolves", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  world.domesticUnrest = { byNationId: new Map([[b.id, { pressure: 90, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  for (let year = 1; year < 200 && faction.memberIds.length > 1; year++) review(world, year * 36);
  assert.deepEqual(faction.memberIds, [a.id]);
  assert.equal(isFederation(faction), false);
  assert((world.events ?? []).some((event) => event.message.startsWith("Secession from federation: ")));
  assert((world.events ?? []).some((event) => event.message.startsWith("Federation dissolved: ")));
});

test("the federal presidency rotates between members every term", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 36;
  faction.leaderId = a.id;
  const chronicle = createChronicle();
  for (let year = 2; year <= 6; year++) { review(world, year * 36); observeChronicle(world, chronicle); }
  const expected = [a.id, b.id].sort()[([a.id, b.id].sort().indexOf(a.id) + 1) % 2];
  assert.equal(faction.leaderId, expected);
  assert(chronicle.entries.some((entry) => entry.kind === "federal-presidency" && entry.names.length === 2));
});

test("a rich federal peer bails out a restless member before it secedes", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  a.treasury!.balance = 1000;
  b.treasury!.balance = 0;
  world.domesticUnrest = { byNationId: new Map([[b.id, { pressure: 55, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "crisis", revolutions: 0 }]]) };
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  review(world, 36);
  observeChronicle(world, chronicle);
  assert(world.domesticUnrest.byNationId.get(b.id)!.pressure < 55);
  assert(b.treasury!.balance >= 30);
  assert(chronicle.entries.some((entry) => entry.kind === "federal-bailout" && entry.names.length === 2));
});

test("a federation has a federal layer whose fund fills and whose council passes acts", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  a.treasury!.balance = 500; b.treasury!.balance = 500;
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 1; year <= 12; year++) review(world, year * 36);
  const federal = getFederalState(faction);
  assert(federal.actsPassed >= 1);
  assert(federal.autonomy >= 0 && federal.autonomy <= 100);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "federal-act" && entry.names.length === 4));
});

test("high autonomy turns the union into a confederation and crushed autonomy breeds unrest", () => {
  const { world, faction, a } = scene();
  faction.federalSince = 0;
  faction.name = "Test Federation";
  getFederalState(faction).autonomy = 90;
  review(world, 36);
  assert.equal(isConfederation(faction), true);
  assert.match(faction.name, /Confederation$/);
  getFederalState(faction).autonomy = 10;
  world.domesticUnrest = { byNationId: new Map([[a.id, { pressure: 0, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "stable", revolutions: 0 }]]) };
  review(world, 72);
  assert(world.domesticUnrest!.byNationId.get(a.id)!.pressure > 0);
  assert.match(faction.name, /Federation$/);
});

test("dissolution shares the federal fund among the survivors", () => {
  const { world, faction, a } = scene();
  faction.memberIds = [a.id];
  getFederalState(faction).fund = 100;
  a.treasury!.balance = 0;
  dissolveFederalUnion(world, faction);
  assert.equal(a.treasury!.balance, 100);
  assert.equal(faction.federal, undefined);
});

test("the federal fund pays a war chest to a member at war", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  getFederalState(faction).fund = 100;
  a.treasury!.balance = 0; b.treasury!.balance = 0;
  world.wars.push({ nationAId: a.id, nationBId: "enemy" } as never);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  review(world, 36);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "federal-mobilization" && entry.names.length === 2));
});

test("a federation with near-zero autonomy unifies into a single state", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  getFederalState(faction).autonomy = 0;
  a.character = createDoctrineCharacter("merchant"); b.character = createDoctrineCharacter("merchant");
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 1; year <= 10 && b.macroRegionIds.length; year++) { getFederalState(faction).autonomy = Math.min(getFederalState(faction).autonomy, 5); review(world, year * 36); }
  assert.equal(b.macroRegionIds.length, 0);
  assert.equal(b.integratedIntoId, a.id);
  assert(a.macroRegionIds.length > 0);
  assert.equal(isFederation(faction), false);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "federal-unification" && entry.names.length === 2));
});

test("the council founds a customs union, then a federal court once members are aggrieved", () => {
  const { world, faction, a, b } = scene();
  faction.federalSince = 0;
  a.character = createDoctrineCharacter("merchant"); b.character = createDoctrineCharacter("merchant");
  world.domesticUnrest = { byNationId: new Map() };
  review(world, 36);
  assert.equal(getFederalState(faction).customsUnion, true);
  const unrest = { pressure: 30, lowSupportSlowTicks: 0, lastSlowTick: 0, cooldownUntilSlowTick: 0, phase: "stable" as const, revolutions: 0 };
  world.domesticUnrest = { byNationId: new Map([[a.id, { ...unrest }], [b.id, { ...unrest }]]) };
  review(world, 72);
  assert.equal(getFederalState(faction).court, true);
});

test("a federation left with one member dissolves at the next review", () => {
  const { world, faction, a } = scene();
  faction.federalSince = 0;
  faction.memberIds = [a.id];
  review(world, 36);
  assert.equal(isFederation(faction), false);
});
