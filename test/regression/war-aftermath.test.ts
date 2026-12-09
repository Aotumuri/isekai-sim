// Verifies war aftermath: a long war's end relieves the victor, unsettles the loser and names a treaty.
import assert from "node:assert/strict";
import test from "node:test";
import { AFTERMATH_MIN_DAYS, DEFEAT_UNREST, TREATY_CALM, updateWarAftermath } from "../../src/sim/war-aftermath";
import { getRelation } from "../../src/sim/diplomacy";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function setup() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [a, b] = world.nations;
  return { world, a: a!, b: b! };
}

test("a long war's end shifts unrest to the loser and names a treaty", () => {
  const { world, a, b } = setup();
  declareWar(world.wars, a.id, b.id, world.time.fastTick);
  updateWarAftermath(world);
  // The victor gains a region from the loser during the war.
  const moved = b.macroRegionIds.pop()!;
  a.macroRegionIds.push(moved);
  world.time.fastTick += Math.ceil(AFTERMATH_MIN_DAYS / 1) + 10;
  world.wars.length = 0;
  const before = getDomesticUnrest(world, b.id).pressure;
  getRelation(world, a.id, b.id).tension = 50;
  updateWarAftermath(world);
  assert.equal(getRelation(world, a.id, b.id).tension, 50 - TREATY_CALM);
  assert.equal(getDomesticUnrest(world, b.id).pressure, Math.min(100, before + DEFEAT_UNREST));
  assert(world.events!.some((event) => event.message.startsWith("Treaty of ")));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "treaty" && mark.toId), "the treaty leaves a map mark");
});

test("a short war leaves no aftermath", () => {
  const { world, a, b } = setup();
  declareWar(world.wars, a.id, b.id, world.time.fastTick);
  updateWarAftermath(world);
  a.macroRegionIds.push(b.macroRegionIds.pop()!);
  world.wars.length = 0;
  updateWarAftermath(world);
  assert(!(world.events ?? []).some((event) => event.message.startsWith("Treaty of ")));
});
