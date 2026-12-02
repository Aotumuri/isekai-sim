// Verifies that two hostile blocs trigger a cold war headline and that it ends when relations thaw.
import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { getRelation } from "../../src/sim/diplomacy";
import { getFactionState, type Faction } from "../../src/sim/factions";
import type { NationId } from "../../src/worldgen/nation";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function faction(id: string, name: string, memberIds: NationId[]): Faction {
  return { id, name, founderId: memberIds[0]!, leaderId: memberIds[0]!, memberIds, createdAtSlowTick: 0,
    charter: { allowedIdeologyIds: [], defensiveObligation: "voluntary", offensiveObligation: "none", considerPersonality: false } };
}

test("hostile blocs start a cold war and a thaw ends it", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b, c, d] = world.nations.map((nation) => nation.id);
  const state = getFactionState(world);
  state.factions.push(faction("f0", "Red Pact", [a!, b!]), faction("f1", "Blue League", [c!, d!]));
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const setOpinion = (value: number) => { for (const x of [a!, b!]) for (const y of [c!, d!]) getRelation(world, x, y).opinion = value; };
  setOpinion(-40);
  world.time.slowTick = 36;
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "cold-war" && entry.names.length === 2));
  setOpinion(30);
  world.time.slowTick = 72;
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "cold-war-ended"));
});
