// Verifies boomtowns: fortune founds a city in an empty district, bumps the building version and leaves a map mark.
import assert from "node:assert/strict";
import test from "node:test";
import { abandonCity, foundBoomtown, GHOST_TOWN_PERCENT } from "../../src/sim/boomtowns";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("a boomtown rises in an empty district of the nation", () => {
  const world = createSeededWorld({ quick: true });
  const owners = getOwnerByMesoId(world), regions = getMesoById(world);
  const nation = world.nations.find((item) => [...owners].some(([id, owner]) => owner === item.id && regions.get(id)!.building === null))!;
  const districts = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
  const cities = nation.initialCityCount, version = world.buildingVersion;
  const id = foundBoomtown(world, nation, districts, "gold-rush");
  assert(id, "an empty district should exist");
  assert.equal(regions.get(id)!.building, "city");
  assert.equal(nation.initialCityCount, cities + 1);
  assert(world.buildingVersion > version);
  assert((world.events ?? []).some((event) => event.message.startsWith("Boomtown in ")));
  assert((world.eventMarks ?? []).some((mark) => mark.fromId === id));
});

test("no boomtown rises when every district is taken", () => {
  const world = createSeededWorld({ quick: true });
  const nation = world.nations[0]!;
  assert.equal(foundBoomtown(world, nation, [], "golden-age"), null);
});

test("a plague eventually empties a non-capital city, never the capital", () => {
  const world = createSeededWorld({ quick: true });
  const owners = getOwnerByMesoId(world), regions = getMesoById(world);
  const nation = world.nations.find((item) => [...owners].filter(([id, owner]) => owner === item.id && regions.get(id)!.building === "city" && id !== item.capitalMesoId).length > 0)!;
  const districts = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
  let emptied: string | null = null;
  for (let tick = 0; tick < 400 && !emptied; tick++) { world.time.slowTick = tick; emptied = abandonCity(world, nation, districts); }
  assert(GHOST_TOWN_PERCENT > 0 && emptied, "some epidemic should empty a city");
  assert.equal(regions.get(emptied as never)!.building, null);
  assert.equal(regions.get(nation.capitalMesoId)!.building, "capital");
});
