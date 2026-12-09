// Verifies winter attrition: land units on foreign soil lose men once per winter, units at home do not.
import assert from "node:assert/strict";
import test from "node:test";
import { STORM_ATTRITION, WINTER_ATTRITION, updateAutumnStorms, updateWinterAttrition } from "../../src/sim/winter-attrition";
import { createUnitForType } from "../../src/sim/create-units";
import { createUnitId } from "../../src/sim/unit";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

test("units on foreign soil lose men once per winter and home units are spared", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const [a, b] = world.nations;
  const own = [...getOwnerByMesoId(world)];
  const foreign = createUnitForType(createUnitId(world.unitIdCounter++), a!.id, own.find(([, id]) => id === b!.id)![0], "Infantry");
  const home = createUnitForType(createUnitId(world.unitIdCounter++), a!.id, own.find(([, id]) => id === a!.id)![0], "Infantry");
  world.units = [foreign, home];
  const foreignBefore = foreign.manpower, homeBefore = home.manpower;
  for (let tick = 0; tick < 4000; tick++) {
    world.time.fastTick = tick;
    updateWinterAttrition(world);
    if (foreign.manpower < foreignBefore) break;
  }
  assert(foreign.manpower < foreignBefore, "winter should eventually thin the foreign unit");
  assert.equal(home.manpower, homeBefore);
  assert(Math.abs(foreign.manpower - foreignBefore * (1 - WINTER_ATTRITION)) < 1e-6);
  const after = foreign.manpower;
  updateWinterAttrition(world);
  assert.equal(foreign.manpower, after, "only once per winter");
});

test("autumn storms thin navies once a year", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true });
  const nation = world.nations[0]!;
  const ship = createUnitForType(createUnitId(world.unitIdCounter++), nation.id, nation.capitalMesoId, "CombatShip");
  world.units = [ship];
  const before = ship.manpower;
  for (let tick = 0; tick < 4000 && ship.manpower === before; tick++) {
    world.time.fastTick = tick;
    updateAutumnStorms(world);
  }
  assert(Math.abs(ship.manpower - before * (1 - STORM_ATTRITION)) < 1e-6);
  const after = ship.manpower;
  updateAutumnStorms(world);
  assert.equal(ship.manpower, after, "only once per autumn");
});
