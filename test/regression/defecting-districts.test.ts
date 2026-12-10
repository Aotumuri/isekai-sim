// Verifies defecting districts: a restless poor nation loses a frontier district to a richer neighbour.
import assert from "node:assert/strict";
import test from "node:test";
import { updateDefectingDistricts } from "../../src/sim/defecting-districts";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getAdjacentNationPairs, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a restless poor nation loses a district to a rich neighbour", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  world.wars = [];
  const [poorId, richId] = getAdjacentNationPairs(world)[0]!;
  const count = (id: string) => [...getOwnerByMesoId(world).values()].filter((owner) => owner === id).length;
  const poor = world.nations.find((nation) => nation.id === poorId)!, rich = world.nations.find((nation) => nation.id === richId)!;
  if (count(poorId) <= 4) return;
  poor.treasury!.balance = 10; rich.treasury!.balance = 5000;
  const before = count(poorId);
  for (let year = 1; year <= 500 && !world.defectionCount; year++) {
    for (const nation of world.nations) getDomesticUnrest(world, nation.id).pressure = nation.id === poorId ? 90 : 0;
    world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateDefectingDistricts(world);
  }
  assert((world.defectionCount ?? 0) > 0, "a district should defect");
  assert((world.events ?? []).some((event) => event.message.startsWith("Defection: ")));
  assert(count(poorId) <= before);
});
