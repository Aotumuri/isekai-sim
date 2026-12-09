// Verifies ruin treasures: the owner of a standing ruin eventually unearths a hoard.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIN_TREASURE_CASH, updateRuinTreasures } from "../../src/sim/ruin-treasures";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("the owner of a ruin unearths a hoard over time", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const districtId = [...getOwnerByMesoId(world).keys()][0]!;
  const owner = world.nations.find((nation) => nation.id === getOwnerByMesoId(world).get(districtId))!;
  world.ruins = [{ nationId: world.nations[0]!.id, districtId, tick: 1e9 }];
  owner.treasury!.balance = 0;
  for (let year = 1; year <= 300 && !world.ruinTreasureCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateRuinTreasures(world); }
  assert((world.ruinTreasureCount ?? 0) > 0, "a hoard should be found");
  assert(owner.treasury!.balance >= RUIN_TREASURE_CASH);
  assert((world.events ?? []).some((event) => event.message.startsWith("Buried hoard: ")));
});
