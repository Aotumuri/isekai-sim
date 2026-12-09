// Verifies partisans: occupied districts of a warring owner eventually rise and are liberated, with a map mark and event.
import assert from "node:assert/strict";
import test from "node:test";
import { updatePartisans } from "../../src/sim/partisans";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("an occupied district in a running war is eventually liberated by partisans", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [attacker, defender] = [world.nations[0]!, world.nations[1]!];
  declareWar(world.wars, attacker.id, defender.id, 0);
  const lost = [...getOwnerByMesoId(world)].find(([, owner]) => owner === defender.id)![0];
  world.occupation.mesoById.set(lost, attacker.id);
  const version = world.occupation.version;
  for (let year = 1; year < 300 && world.occupation.mesoById.has(lost); year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    updatePartisans(world);
  }
  assert.equal(world.occupation.mesoById.has(lost), false);
  assert(world.occupation.version > version);
  assert((world.events ?? []).some((event) => event.message.startsWith("Partisans: ")));
  assert((world.eventMarks ?? []).some((mark) => mark.fromId === lost));
});
