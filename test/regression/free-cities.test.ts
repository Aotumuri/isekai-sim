// Verifies free cities: a busy hub in a restless nation eventually breaks away as a new nation.
import assert from "node:assert/strict";
import test from "node:test";
import { FREE_CITY_MIN_OWNER_DISTRICTS, FREE_CITY_MIN_TRAFFIC, FREE_CITY_UNREST, updateFreeCities } from "../../src/sim/free-cities";
import { getCommerceState } from "../../src/sim/commerce-state";
import { getDomesticUnrest } from "../../src/sim/domestic-unrest";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a rich hub in a restless nation breaks away as a free city", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true, tradeEnabled: true });
  const owners = [...getOwnerByMesoId(world)];
  const owner = world.nations.find((nation) => owners.filter(([, id]) => id === nation.id).length >= FREE_CITY_MIN_OWNER_DISTRICTS)!;
  const regionId = owners.find(([id, nationId]) => nationId === owner.id && id !== owner.capitalMesoId)![0];
  getCommerceState(world).hubs.set(regionId, { regionId, ownerId: owner.id, name: "Testport", traffic: FREE_CITY_MIN_TRAFFIC + 50, peakTraffic: 300, tollPercent: 10, tollsCollected: 0, foundedSlowTick: 0 });
  const nationsBefore = world.nations.length;
  for (let year = 1; year <= 400 && world.nations.length === nationsBefore; year++) {
    getDomesticUnrest(world, owner.id).pressure = FREE_CITY_UNREST + 10;
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 10;
    updateFreeCities(world);
  }
  assert.equal(world.nations.length, nationsBefore + 1, "the hub should break away");
  assert((world.events ?? []).some((event) => event.message.startsWith("Free city:")));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "freecity"), "the free city leaves a map mark");
});
