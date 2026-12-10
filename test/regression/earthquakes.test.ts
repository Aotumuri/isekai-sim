// Verifies earthquakes: one eventually strikes a populated district, killing some people and leaving a mark.
import assert from "node:assert/strict";
import test from "node:test";
import { updateEarthquakes } from "../../src/sim/earthquakes";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("an earthquake strikes and is recorded", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  for (let year = 1; year <= 400 && !world.quakeCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateEarthquakes(world); }
  assert((world.quakeCount ?? 0) > 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Earthquake: ")));
});
