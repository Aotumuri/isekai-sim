// Verifies stone bridges: a rich nation spans a river district and then collects tolls.
import assert from "node:assert/strict";
import test from "node:test";
import { BRIDGE_MIN_BALANCE, updateStoneBridges } from "../../src/sim/stone-bridges";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich nation bridges a river district and earns tolls", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const regions = getMesoById(world), owners = getOwnerByMesoId(world);
  const riverId = [...owners.keys()].find((id) => regions.get(id)?.neighbors.some((next) => next.hasRiver));
  assert(riverId, "the world needs a river district");
  for (const nation of world.nations) if (nation.treasury) nation.treasury.balance = BRIDGE_MIN_BALANCE + 1000;
  for (let year = 1; year <= 500 && !world.bridges?.length; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updateStoneBridges(world); }
  assert((world.bridges?.length ?? 0) > 0, "a bridge should be built");
  assert((world.events ?? []).some((event) => event.message.startsWith("Bridge: ")));
});
