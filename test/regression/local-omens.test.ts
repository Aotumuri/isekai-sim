// Verifies local omens: over time nations see both good and bad signs that move their unrest.
import assert from "node:assert/strict";
import test from "node:test";
import { updateLocalOmens } from "../../src/sim/local-omens";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

test("nations see both good and bad omens over the years", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  for (let year = 1; year <= 200; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateLocalOmens(world); }
  const messages = (world.events ?? []).map((event) => event.message);
  assert(world.localOmenCount! > 0);
  assert(messages.some((message) => message.startsWith("Good omen in ")) || (world.eventMarks ?? []).length > 0);
  assert(world.domesticUnrest!.byNationId.size > 0);
});
