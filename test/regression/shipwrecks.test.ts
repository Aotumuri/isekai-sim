// Verifies shipwrecks: a dark port eventually loses ships, while a lit port never does.
import assert from "node:assert/strict";
import test from "node:test";
import { updateShipwrecks } from "../../src/sim/shipwrecks";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a port without a lighthouse suffers shipwrecks and a lit one does not", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const regions = getMesoById(world);
  for (const region of regions.values()) if (region.building === "port") region.building = null;
  const [portId, ownerId] = [...getOwnerByMesoId(world)].find(([id]) => regions.get(id)?.type !== "sea")!;
  regions.get(portId)!.building = "port";
  world.lighthouses = [portId];
  const owner = world.nations.find((nation) => nation.id === ownerId)!;
  owner.treasury!.balance = 500;
  for (let year = 1; year <= 400; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateShipwrecks(world); }
  assert.equal(world.shipwreckCount ?? 0, 0);
  world.lighthouses = [];
  for (let year = 401; year <= 1200 && !world.shipwreckCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateShipwrecks(world); }
  assert((world.shipwreckCount ?? 0) > 0);
  assert(owner.treasury!.balance < 500);
  assert((world.events ?? []).some((event) => event.message.startsWith("Shipwreck: ")));
});
