// Verifies pirate bands: corsairs appear off an unlit port, plunder its owner, and are crushed or fade.
import assert from "node:assert/strict";
import test from "node:test";
import { updatePirateBands } from "../../src/sim/pirate-bands";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("pirates appear, plunder and are eventually dealt with", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const regions = getMesoById(world), owners = getOwnerByMesoId(world);
  for (const region of regions.values()) if (region.building === "port") region.building = null;
  const ownerId = [...owners.values()][0]!;
  const mine = [...owners].filter(([, owner]) => owner === ownerId).map(([id]) => id).filter((id) => regions.get(id)?.type === "land").slice(0, 2);
  assert.equal(mine.length, 2);
  for (const id of mine) regions.get(id)!.building = "port";
  const nation = world.nations.find((item) => item.id === ownerId)!;
  nation.treasury!.balance = 20;
  for (let year = 1; year <= 600 && !world.pirateCount; year++) { world.time.slowTick = year * 36; world.time.fastTick = year * 365; updatePirateBands(world); }
  assert((world.pirateCount ?? 0) > 0, "pirates should appear");
  assert((world.events ?? []).some((event) => event.message.startsWith("Pirates: ")));
  const year = (world.pirateYear ?? 0) + 1;
  const before = nation.treasury!.balance;
  world.time.slowTick = year * 36; world.time.fastTick = year * 365; updatePirateBands(world);
  assert(nation.treasury!.balance < before || before === 0);
  nation.treasury!.balance = 5000;
  for (let next = year + 1; next <= year + 200 && world.pirateBands?.length; next++) { world.time.slowTick = next * 36; world.time.fastTick = next * 365; updatePirateBands(world); }
  assert((world.pirateCrushCount ?? 0) > 0);
});
