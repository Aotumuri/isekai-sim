// Verifies phoenix cities: a rich peaceful owner rebuilds a razed ruined capital, a poor one does not.
import assert from "node:assert/strict";
import test from "node:test";
import { PHOENIX_MIN_BALANCE, updatePhoenixCities } from "../../src/sim/phoenix-cities";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich owner rebuilds a ruined capital, a poor one does not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const districtId = [...getOwnerByMesoId(world).keys()].find((id) => getMesoById(world).get(id)?.type !== "sea")!;
  const region = getMesoById(world).get(districtId)!;
  region.building = null;
  world.ruins = [{ nationId: world.nations[0]!.id, districtId, tick: 0 }];
  const owner = world.nations.find((nation) => nation.id === getOwnerByMesoId(world).get(districtId))!;
  world.wars = [];
  owner.treasury!.balance = 0;
  for (let year = 1; year <= 20; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updatePhoenixCities(world); }
  assert.equal(region.building, null);
  owner.treasury!.balance = PHOENIX_MIN_BALANCE + 1000;
  world.ruins[0]!.tick = 20 * 365;
  for (let year = 21; year <= 60 && region.building === null; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updatePhoenixCities(world); }
  assert.equal(region.building, "city");
  assert((world.events ?? []).some((event) => event.message.startsWith("Phoenix city: ")));
});
