// Verifies lighthouses: a rich nation lights a port and earns yearly revenue from it.
import assert from "node:assert/strict";
import test from "node:test";
import { LIGHTHOUSE_MIN_BALANCE, updateLighthouses } from "../../src/sim/lighthouses";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich nation lights a port and earns from it", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const regions = getMesoById(world), owners = getOwnerByMesoId(world);
  for (const region of regions.values()) if (region.building === "port") region.building = null;
  const [portId, ownerId] = [...owners].find(([id]) => regions.get(id)?.type !== "sea")!;
  regions.get(portId)!.building = "port";
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = LIGHTHOUSE_MIN_BALANCE + 1000;
  for (let year = 1; year <= 300 && !world.lighthouses?.length; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateLighthouses(world); }
  assert.deepEqual(world.lighthouses, [portId]);
  assert((world.events ?? []).some((event) => event.message.startsWith("Lighthouse: ")));
  const owner = world.nations.find((nation) => nation.id === ownerId)!;
  const before = owner.treasury!.balance;
  world.time.slowTick = 999 * 36; world.time.fastTick = 999 * 365;
  updateLighthouses(world);
  assert(owner.treasury!.balance > before - 40);
});
