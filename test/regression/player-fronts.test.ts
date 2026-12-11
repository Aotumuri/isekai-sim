import assert from "node:assert/strict";
import test from "node:test";
import { createFixedSocietyWorld, fixedSocietyDistrict } from "../helpers/fixed-society-world";
import { createUnitForType } from "../../src/sim/create-units";
import { createUnitId } from "../../src/sim/unit";
import { declareWar } from "../../src/sim/war-state";
import { enterPlayerNation, getPlayerNation } from "../../src/sim/player-nation";
import { setPlayerCommandMode } from "../../src/sim/player-land-orders";
import { setPlayerFront, updatePlayerFronts } from "../../src/sim/player-fronts";
import { getMesoById, getNeighborsById, getOwnerByMesoId } from "../../src/sim/world-cache";
import { getPlayerLandingIssue, listPlayerLandings } from "../../src/sim/player-landings";
import { getPlayerWarSummaries } from "../../src/sim/player-war-summary";
import { getTreatyIssue } from "../../src/sim/diplomacy";
import { addPlayerLine, removePlayerLine } from "../../src/sim/player-lines";
import { getDealBasket, submitDeal, toggleDealDistrict } from "../../src/sim/player-deal";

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

test("an offensive front gathers its troops beside one enemy district, strikes together and recalls them when set back to defend", () => {
  const { world, foreign } = fronted();
  const player = getPlayerNation(world)!;
  const total = world.units.filter((unit) => unit.nationId === player.nationId && unit.domain === "land" && unit.manpower > 0).length;
  setPlayerFront(world, foreign.id, "offensive", 0.5);
  updatePlayerFronts(world);
  const owners = getOwnerByMesoId(world);
  const thrust = player.fronts!.get(foreign.id)!.thrust!;
  assert.ok(thrust, "the offensive picks a target");
  assert.equal(owners.get(thrust.targetId), foreign.id);
  assert.equal(owners.get(thrust.stagingId), player.nationId);
  assert(player.landOrders.size > 0);
  assert(player.landOrders.size <= Math.ceil(total * 0.5));
  for (const target of player.landOrders.values()) assert.equal(target, thrust.stagingId, "troops first gather at one district");
  // Once the troops have gathered, the whole thrust strikes the target.
  for (const unit of world.units) if (player.landOrders.has(unit.id)) unit.regionId = thrust.stagingId;
  updatePlayerFronts(world);
  assert.equal(thrust.phase, "attack");
  for (const target of player.landOrders.values()) assert.equal(target, thrust.targetId);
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

test("a drawn line stations troops on its districts in peacetime and releases them when removed", () => {
  const { world, home } = fronted();
  world.wars.length = 0;
  const player = getPlayerNation(world)!;
  const owners = getOwnerByMesoId(world);
  const own = [...owners].filter(([, owner]) => owner === home.id).map(([id]) => id).slice(0, 3);
  const line = addPlayerLine(world, own, 1)!;
  assert(line);
  updatePlayerFronts(world);
  assert(player.landOrders.size > 0);
  assert([...player.landOrders.values()].every((target) => own.includes(target)));
  removePlayerLine(world, line.id);
  assert.equal(player.landOrders.size, 0);
});

test("a line into enemy land is only standable while at war", () => {
  const { world, foreign } = fronted();
  const enemyDistrict = [...getOwnerByMesoId(world)].find(([, owner]) => owner === foreign.id)![0];
  assert(addPlayerLine(world, [enemyDistrict], 0.5));
  world.wars.length = 0;
  assert.equal(addPlayerLine(world, [enemyDistrict], 0.5), undefined);
});

test("a deal basket sends peace terms and reports the sim's refusal", () => {
  const { world, home, foreign } = fronted();
  const basket = getDealBasket(world, foreign.id);
  const district = [...getOwnerByMesoId(world)].find(([, owner]) => owner === foreign.id)![0];
  toggleDealDistrict(world, foreign.id, "requested", district);
  assert.deepEqual(basket.requested, [district]);
  const result = submitDeal(world, home.id, basket, "peace");
  assert(result.ok || result.detail);
});

test("a landing that cannot be planned names its reason", () => {
  const { world, home, foreign } = fronted();
  const owners = getOwnerByMesoId(world);
  const ownDistrict = [...owners].find(([, owner]) => owner === home.id)![0];
  assert.equal(getPlayerLandingIssue(world, ownDistrict, 1), "not-enemy");
  const neighbors = getNeighborsById(world), regions = getMesoById(world);
  const inland = [...owners].find(([id, owner]) => owner === foreign.id &&
    !(neighbors.get(id) ?? []).some((next) => regions.get(next)?.type === "sea") && regions.get(id)?.building !== "port");
  if (inland) assert.equal(getPlayerLandingIssue(world, inland[0], 1), "not-coast");
  assert.deepEqual(listPlayerLandings(world), []);
});

test("the war summary counts holdings and their trend", () => {
  const { world, home, foreign } = fronted();
  const player = getPlayerNation(world)!;
  updatePlayerFronts(world);
  const owners = getOwnerByMesoId(world);
  const enemyDistrict = [...owners].find(([, owner]) => owner === foreign.id)![0];
  world.occupation.mesoById.set(enemyDistrict, home.id);
  world.time.fastTick += 10;
  const [summary] = getPlayerWarSummaries(world);
  assert.equal(summary!.enemyId, foreign.id);
  assert.equal(summary!.weHold, 1);
  assert.equal(summary!.theyHold, 0);
  assert.equal(summary!.trend, 1);
  assert.equal(summary!.trendDays, 10);
  assert.ok(player.warHistory?.has(foreign.id));
});
