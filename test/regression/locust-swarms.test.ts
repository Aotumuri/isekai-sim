// Verifies locust swarms: one eventually strikes a populated district and is recorded.
import assert from "node:assert/strict";
import test from "node:test";
import { updateLocustSwarms } from "../../src/sim/locust-swarms";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("a locust swarm strikes and is recorded", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  for (let year = 1; year <= 400 && !world.locustCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateLocustSwarms(world); }
  assert((world.locustCount ?? 0) > 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Locusts: ")));
});
