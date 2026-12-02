// Verifies that a trusted neutral nation mediates a long war and tires both sides.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { MEDIATION_FATIGUE, updateWarMediation } from "../../src/sim/war-mediation";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createDoctrineCharacter } from "../../src/sim/nation-character";

test("a long war is eventually mediated by a trusted, cooperative neutral nation", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars.length = 0;
  const [a, b, c] = world.nations;
  const war = declareWar(world.wars, a!.id, b!.id, 0)!;
  c!.character = createDoctrineCharacter("merchant");
  getRelation(world, c!.id, a!.id).trust = 80;
  getRelation(world, c!.id, b!.id).trust = 80;
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  let mediated = false;
  for (let year = 1; year < 200 && !mediated; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36;
    updateWarMediation(world);
    mediated = (world.events ?? []).some((event) => event.message.startsWith("Mediation: "));
  }
  assert(mediated);
  assert(war.exhaustionByNationId!.get(a!.id)!.fatigue >= MEDIATION_FATIGUE);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "mediation" && entry.names.length === 3));
});
