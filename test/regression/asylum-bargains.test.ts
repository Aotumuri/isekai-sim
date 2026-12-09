// Verifies asylum bargains: a large refugee flow earns the host influence and the source nation's grievance.
import assert from "node:assert/strict";
import test from "node:test";
import { ASYLUM_GRIEVANCE, ASYLUM_MIN_REFUGEES, settleAsylumBargains } from "../../src/sim/asylum-bargains";
import { getInfluence, getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a large cross-border refugee flow gives the host influence and the source a grievance, once per cooldown", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const owners = [...getOwnerByMesoId(world)];
  const from = owners[0]!;
  const to = owners.find(([, id]) => id !== from[1])!;
  const flows = [{ fromId: from[0], toId: to[0], amount: ASYLUM_MIN_REFUGEES + 5 }];
  const influenceBefore = getInfluence(world, to[1]);
  const grievanceBefore = getRelation(world, from[1], to[1]).grievance;
  settleAsylumBargains(world, flows);
  assert(getInfluence(world, to[1]) > influenceBefore);
  assert.equal(getRelation(world, from[1], to[1]).grievance, grievanceBefore + ASYLUM_GRIEVANCE);
  settleAsylumBargains(world, flows);
  assert.equal(getRelation(world, from[1], to[1]).grievance, grievanceBefore + ASYLUM_GRIEVANCE, "cooldown blocks a repeat");
  assert.equal(world.events!.filter((event) => event.message.startsWith("Asylum:")).length, 1);
});

test("small flows are ignored", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const owners = [...getOwnerByMesoId(world)];
  const to = owners.find(([, id]) => id !== owners[0]![1])!;
  settleAsylumBargains(world, [{ fromId: owners[0]![0], toId: to[0], amount: 1 }]);
  assert.equal(world.asylumLedger?.size ?? 0, 0);
});
