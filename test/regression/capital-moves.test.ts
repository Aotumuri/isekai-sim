// Verifies capital moves: an exposed frontier capital eventually shifts to a safe interior city, and the buildings follow.
import assert from "node:assert/strict";
import test from "node:test";
import { MIN_DISTRICTS_FOR_MOVE, updateCapitalMoves } from "../../src/sim/capital-moves";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getMesoById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("an exposed capital moves to a safe interior city and the buildings follow", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const owners = getOwnerByMesoId(world), meso = getMesoById(world);
  const exposure = (id: string, nationId: string) => meso.get(id as never)!.neighbors.filter(({ id: n }) => meso.get(n)!.type !== "sea" && owners.get(n) !== nationId).length;
  let setup: { nationId: string; exposed: string; interior: string } | undefined;
  for (const nation of world.nations) {
    const ids = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
    if (ids.length < MIN_DISTRICTS_FOR_MOVE) continue;
    const exposed = ids.find((id) => exposure(id, nation.id) >= 2), interior = ids.find((id) => exposure(id, nation.id) === 0);
    if (exposed && interior) { setup = { nationId: nation.id, exposed, interior }; break; }
  }
  assert(setup, "the quick world should hold a nation with an exposed and an interior district");
  const nation = world.nations.find((item) => item.id === setup!.nationId)!;
  meso.get(nation.capitalMesoId)!.building = "city";
  meso.get(setup.exposed as never)!.building = "capital";
  meso.get(setup.interior as never)!.building = "city";
  nation.capitalMesoId = setup.exposed as never;
  const versionBefore = world.buildingVersion;
  for (let year = 1; year <= 600 && nation.capitalMesoId === setup.exposed; year++) {
    world.time.fastTick = year * 365 + 100;
    world.time.slowTick = year * 36 + 10;
    updateCapitalMoves(world);
  }
  assert.notEqual(nation.capitalMesoId, setup.exposed, "the capital should eventually move");
  assert.equal(meso.get(nation.capitalMesoId)!.building, "capital");
  assert.equal(meso.get(setup.exposed as never)!.building, "city");
  assert(world.buildingVersion > versionBefore);
  assert((world.events ?? []).some((event) => event.message.startsWith("Capital moved:")));
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "move"), "the move leaves a map arrow");
  assert((world.oldCapitals ?? []).some((old) => old.districtId === (setup!.exposed as never) && old.nationId === nation.id), "the old capital joins the trail");
});
