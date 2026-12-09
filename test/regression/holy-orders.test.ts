// Verifies that nations with a zealous state faith found holy orders, tithe them and lose them when the faith is gone.
import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { getHolyOrders, ORDER_REVIEW_OFFSET, updateHolyOrders } from "../../src/sim/holy-orders";
import { getReligionState, getStateReligion } from "../../src/sim/religions";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  for (const religion of getReligionState(world).byId.values()) religion.zeal = 90;
  for (const nation of world.nations) nation.treasury = { ...(nation.treasury ?? ({} as never)), balance: 400 } as typeof nation.treasury;
  return world;
}

function review(world: ReturnType<typeof scene>, year: number) {
  world.time.slowTick = year * 36 + ORDER_REVIEW_OFFSET;
  updateHolyOrders(world);
}

test("a zealous state faith eventually founds a holy order that grows on tithes", () => {
  const world = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 1; year <= 30 && !getHolyOrders(world).length; year++) review(world, year);
  const order = getHolyOrders(world)[0];
  assert(order);
  const nation = world.nations.find((item) => item.id === order.nationId)!;
  const before = order.strength;
  nation.treasury!.balance = 400;
  review(world, 40);
  assert(order.strength > before);
  assert(nation.treasury!.balance < 400);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "order-founded" && entry.names.length === 2));
});

test("an order without a treasury to tithe from fades away", () => {
  const world = scene();
  for (let year = 1; year <= 30 && !getHolyOrders(world).length; year++) review(world, year);
  const order = getHolyOrders(world)[0]!;
  const nation = world.nations.find((item) => item.id === order.nationId)!;
  assert(getStateReligion(world, nation.id));
  nation.treasury!.balance = 0;
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  for (let year = 41; year <= 60 && getHolyOrders(world).includes(order); year++) review(world, year);
  assert.equal(getHolyOrders(world).includes(order), false);
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "order-disbanded"));
});
