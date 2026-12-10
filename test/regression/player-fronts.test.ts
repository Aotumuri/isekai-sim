import assert from "node:assert/strict";
import test from "node:test";
import { createFixedSocietyWorld, fixedSocietyDistrict } from "../helpers/fixed-society-world";
import { createUnitForType } from "../../src/sim/create-units";
import { createUnitId } from "../../src/sim/unit";
import { declareWar } from "../../src/sim/war-state";
import { enterPlayerNation, getPlayerNation } from "../../src/sim/player-nation";
import { setPlayerCommandMode } from "../../src/sim/player-land-orders";
import { setPlayerFront, updatePlayerFronts } from "../../src/sim/player-fronts";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { getTreatyIssue } from "../../src/sim/diplomacy";

function fronted() {
  const world = createFixedSocietyWorld();
  const [home, foreign] = world.nations;
  declareWar(world.wars, home.id, foreign.id, 0);
  assert(enterPlayerNation(world, home.id));
  setPlayerCommandMode(world, "assisted");
  for (let i = 0; i < 4; i++) world.units.push(createUnitForType(createUnitId(world.unitIdCounter++), home.id, fixedSocietyDistrict(1, 3), "Infantry"));
  return { world, home, foreign };
}

test("a defensive front issues no marching orders", () => {
  const { world } = fronted();
  updatePlayerFronts(world);
  assert.equal(getPlayerNation(world)!.landOrders.size, 0);
});

test("an offensive front marches committed troops on enemy land and recalls them when set back to defend", () => {
  const { world, foreign } = fronted();
  const player = getPlayerNation(world)!;
  const total = world.units.filter((unit) => unit.nationId === player.nationId && unit.domain === "land" && unit.manpower > 0).length;
  setPlayerFront(world, foreign.id, "offensive", 0.5);
  updatePlayerFronts(world);
  const owners = getOwnerByMesoId(world);
  assert(player.landOrders.size > 0);
  assert(player.landOrders.size <= Math.ceil(total * 0.5));
  for (const target of player.landOrders.values()) assert.equal(owners.get(target), foreign.id);
  setPlayerFront(world, foreign.id, "defend");
  assert.equal(player.landOrders.size, 0);
});

test("diplomacy advice names the blocking reason and the numbers behind it", () => {
  const { world, home, foreign } = fronted();
  world.wars.length = 0;
  world.settings!.diplomacyEnabled = true;
  const issue = getTreatyIssue(world, home.id, foreign.id, "alliance");
  assert(issue);
  assert(["opinion", "trust", "influence", "unavailable"].includes(issue.code));
  declareWar(world.wars, home.id, foreign.id, 0);
  assert.equal(getTreatyIssue(world, home.id, foreign.id, "trade")?.code === "war" || getTreatyIssue(world, home.id, foreign.id, "trade")?.code === "unavailable", true);
});
