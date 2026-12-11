// Verifies that nations facing an enemy across the sea keep a standing sealift.
import assert from "node:assert/strict";
import test from "node:test";
import { createSeededWorld } from "../helpers/seeded-world";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { getStandingTransportTarget, updateSealiftPrograms } from "../../src/sim/sealift-program";
import { getNationPorts } from "../../src/sim/exploration";
import { getAdjacentNationPairs } from "../../src/sim/world-cache";

test("a nation at war across the sea commissions transports from its treasury", () => {
  const world = createSeededWorld({ seed: 101, width: 640, height: 360, quick: true });
  world.settings = createSimulationSettings();
  const adjacent = new Set(getAdjacentNationPairs(world).map(([a, b]) => `${a}|${b}`));
  const coastal = world.nations.filter((nation) => getNationPorts(world, nation.id).length > 0);
  const pair = coastal.flatMap((a) => coastal.map((b) => [a, b] as const))
    .find(([a, b]) => a !== b && !adjacent.has(`${a.id}|${b.id}`) && !adjacent.has(`${b.id}|${a.id}`));
  assert.ok(pair, "the fixture needs two coastal nations without a shared border");
  const [attacker, target] = pair;
  world.units = world.units.filter((unit) => unit.domain === "land");
  for (const nation of world.nations) nation.treasury = undefined;
  attacker.treasury = { balance: 100, income: 0, spent: {} } as unknown as NonNullable<typeof attacker.treasury>;
  declareWar(world.wars, attacker.id, target.id, 0);
  world.time.slowTick = 3;
  assert.equal(updateSealiftPrograms(world), 1);
  assert.equal(world.units.filter((unit) => unit.nationId === attacker.id && unit.type === "TransportShip").length, 1);
  assert.equal(attacker.treasury!.balance, 95);
});

test("the standing transport pool grows with the army within its bounds", () => {
  assert.equal(getStandingTransportTarget(0), 2);
  assert.equal(getStandingTransportTarget(100), 4);
  assert.equal(getStandingTransportTarget(1_000), 8);
});
