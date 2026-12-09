// Verifies folk heroes: a rising names a hero, and a statue follows only after the delay.
import assert from "node:assert/strict";
import test from "node:test";
import { raiseFolkHero, STATUE_DELAY_YEARS, updateStatues } from "../../src/sim/folk-heroes";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a hero is hailed at once and honoured with a statue after the delay", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const districtId = [...getOwnerByMesoId(world).keys()].find((id) => getMesoById(world).get(id)?.type !== "sea")!;
  const owner = world.nations.find((nation) => nation.id === getOwnerByMesoId(world).get(districtId))!;
  owner.treasury!.balance = 5000;
  world.time.slowTick = 36; world.time.fastTick = 365;
  raiseFolkHero(world, districtId, owner.id);
  assert((world.events ?? []).some((event) => event.message.startsWith("Folk hero: ")));
  for (let year = 2; year < 1 + STATUE_DELAY_YEARS; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateStatues(world); }
  assert.equal(world.statueCount ?? 0, 0);
  world.time.slowTick = (1 + STATUE_DELAY_YEARS) * 36; world.time.fastTick = (1 + STATUE_DELAY_YEARS) * 365;
  updateStatues(world);
  assert.equal(world.statueCount, 1);
  assert((world.events ?? []).some((event) => event.message.startsWith("Statue raised: ")));
});
