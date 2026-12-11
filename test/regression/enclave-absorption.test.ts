// Verifies that landlocked enclaves pass to the one country surrounding them in peacetime.
import assert from "node:assert/strict";
import test from "node:test";
import { createSeededWorld } from "../helpers/seeded-world";
import { findEnclaves, updateEnclaveAbsorption } from "../../src/sim/enclave-absorption";
import { transferTerritories } from "../../src/sim/territory-transfer";
import { declareWar } from "../../src/sim/war-state";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import type { WorldState } from "../../src/sim/world-state";
import type { NationId } from "../../src/worldgen/nation";

/** Gives a landlocked district deep inside some country to another country, and returns the three. */
function plantEnclave(world: WorldState) {
  const owners = getOwnerByMesoId(world), regions = getMesoById(world);
  const capitals = new Set(world.nations.map((nation) => nation.capitalMesoId));
  const district = world.mesoRegions.find((region) => region.type !== "sea" && owners.has(region.id) && !capitals.has(region.id) &&
    region.neighbors.every((next) => regions.get(next.id)?.type !== "sea" && owners.get(next.id) === owners.get(region.id)));
  assert.ok(district, "the fixture needs a landlocked district inside a country");
  const host = owners.get(district.id)!;
  const guest = world.nations.find((nation) => nation.id !== host && nation.macroRegionIds.length)!.id;
  assert.ok(transferTerritories(world, [{ from: host, to: guest, regionIds: [district.id] }], "unilateral"));
  return { district, host, guest };
}

test("an enclave at peace passes to the country around it", () => {
  const world = createSeededWorld({ quick: true });
  const { district, host, guest } = plantEnclave(world);
  assert.deepEqual(findEnclaves(world).filter((item) => item.ownerId === guest).map((item) => [item.surroundingId, item.regionIds]), [[host, [district.id]]]);
  world.time.slowTick = 0;
  assert.ok(updateEnclaveAbsorption(world) >= 1);
  assert.equal(getOwnerByMesoId(world).get(district.id), host);
  assert.equal(findEnclaves(world).filter((item) => item.ownerId === guest).length, 0);
});

test("an enclave is kept while its owner fights the surrounding country", () => {
  const world = createSeededWorld({ quick: true });
  const { district, host, guest } = plantEnclave(world);
  declareWar(world.wars, guest, host, world.time.fastTick);
  world.time.slowTick = 0;
  updateEnclaveAbsorption(world);
  assert.equal(getOwnerByMesoId(world).get(district.id), guest);
});
