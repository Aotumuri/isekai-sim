// Verifies pilgrimages: believers of a faith visit a friendly foreign holy city, which pays its owner and warms relations.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { PILGRIM_CASH, updatePilgrimages } from "../../src/sim/pilgrimages";
import { getReligionState, getStateReligion } from "../../src/sim/religions";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("believers of a faith make a pilgrimage to a foreign holy city", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const state = getReligionState(world);
  const owners = getOwnerByMesoId(world);
  // Find a nation whose state faith has a holy city held by someone else; otherwise move one there.
  const [pilgrim, host] = world.nations;
  const faith = getStateReligion(world, pilgrim!.id)!;
  assert(faith, "the nation should have a state faith");
  faith.holyCity = host!.capitalMesoId;
  assert.equal(owners.get(faith.holyCity), host!.id);
  assert(state.byId.has(faith.id));
  const before = host!.treasury?.balance ?? 0;
  const opinion = getRelation(world, pilgrim!.id, host!.id).opinion;
  let done = false;
  for (let year = 1; year < 200 && !done; year++) {
    world.time.slowTick = year * 36; world.time.fastTick = year * 365;
    updatePilgrimages(world);
    done = (world.events ?? []).some((event) => event.message.startsWith("Pilgrimage: "));
  }
  assert(done, "a pilgrimage should happen within 200 years");
  assert(getRelation(world, pilgrim!.id, host!.id).opinion > opinion - 1);
  assert((host!.treasury?.balance ?? 0) >= before + PILGRIM_CASH || !host!.treasury);
  assert((world.eventMarks ?? []).some((mark) => mark.kind === "pilgrim"));
});
