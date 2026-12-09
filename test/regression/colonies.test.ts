// Verifies exploration, colonization and colonial independence over the frontier lands of a seeded world.
import assert from "node:assert/strict";
import test from "node:test";
import { findColonyAt, foundColony, getColonies, updateColonies, updateColonization } from "../../src/sim/colonies";
import { EXPLORATION_INTERVAL, getNationPorts, updateExploration } from "../../src/sim/exploration";
import { getFrontierLands } from "../../src/sim/frontier";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { isAtWar } from "../../src/sim/war-state";
import { buildWarAdjacency } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true, config: { systems: { colonizationEnabled: true, mobilizationEnabled: false, diplomacyEnabled: true, researchEnabled: false, armsAidEnabled: false, tradeEnabled: false } } });
  world.settings = createSimulationSettings({ colonizationEnabled: true, politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const land = getFrontierLands(world)[0]!;
  const owner = world.nations.find((nation) => getNationPorts(world, nation.id).length > 0)!;
  return { world, land, owner };
}

function yearStep(world: ReturnType<typeof scene>["world"], year: number) {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36;
}

test("a nation sends expeditions that sight unclaimed land", () => {
  const { world, owner } = scene();
  owner.treasury = { ...(owner.treasury ?? ({} as never)), balance: 500 } as typeof owner.treasury;
  for (let step = 1; step < 200 && !getFrontierLands(world).some((land) => land.discoveredBy.length); step++) {
    world.time.slowTick = step * EXPLORATION_INTERVAL;
    world.time.fastTick = world.time.slowTick * 10;
    for (const nation of world.nations) nation.treasury = { ...(nation.treasury ?? ({} as never)), balance: 500 } as typeof nation.treasury;
    updateExploration(world);
  }
  assert(getFrontierLands(world).some((land) => land.discoveredBy.length > 0));
});

test("founding a colony gives the owner the land and a harbor", () => {
  const { world, land, owner } = scene();
  const colony = foundColony(world, owner.id, land);
  const owners = getOwnerByMesoId(world);
  for (const id of land.regionIds) assert.equal(owners.get(id), owner.id);
  assert.equal(land.settledBy, owner.id);
  assert.equal(findColonyAt(world, land.regionIds[0]!)?.id, colony.id);
  assert.equal(getColonies(world, owner.id).length, 1);
  assert(owner.macroRegionIds.length > 0);
  assert(land.regionIds.some((id) => world.mesoRegions.find((region) => region.id === id)!.building === "port"));
});

test("a restless colony breaks away and fights its mother country", () => {
  const { world, land, owner } = scene();
  const colony = foundColony(world, owner.id, land);
  colony.level = 3;
  colony.foundedYear = -20;
  const before = world.nations.length;
  for (let year = 1; year < 80 && world.nations.length === before; year++) {
    yearStep(world, year);
    colony.loyalty = 5;
    owner.character = { doctrine: "expansionist", aggression: 0.9, cooperation: 0.3, innovation: 0.5, thrift: 0.3 };
    updateColonies(world);
  }
  assert.equal(world.nations.length, before + 1);
  const rebel = world.nations[world.nations.length - 1]!;
  assert.equal(getColonies(world, owner.id).length, 0);
  assert(rebel.macroRegionIds.length > 0);
  assert(isAtWar(rebel.id, owner.id, buildWarAdjacency(world.wars)));
  assert.equal(world.wars.find((war) => war.aggressorId === rebel.id)?.cause, "colonial-independence");
  assert(world.units.some((unit) => unit.nationId === rebel.id));
});

test("settlement attempts spend the treasury and never double-settle a land", () => {
  const { world, land, owner } = scene();
  land.discoveredBy.push(owner.id);
  for (let step = 1; step < 300 && !land.settledBy; step++) {
    world.time.slowTick = step * 9;
    world.time.fastTick = world.time.slowTick * 10;
    for (const nation of world.nations) nation.treasury = { ...(nation.treasury ?? ({} as never)), balance: 500 } as typeof nation.treasury;
    updateColonization(world);
  }
  assert.equal(land.settledBy, owner.id);
  assert.equal(getColonies(world).filter((colony) => colony.landId === land.id).length, 1);
});

test("a long-loyal thriving colony is integrated as an ordinary province", () => {
  const { world, land, owner } = scene();
  const colony = foundColony(world, owner.id, land);
  colony.level = 4;
  colony.foundedYear = -30;
  for (let year = 1; year < 40 && getColonies(world, owner.id).length; year++) {
    yearStep(world, year);
    colony.loyalty = 95;
    updateColonies(world);
  }
  assert.equal(getColonies(world, owner.id).length, 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Colony integrated in ")));
});

test("pirates seize the tribute of a colony whose mother country cannot escort it", () => {
  const { world, land, owner } = scene();
  const colony = foundColony(world, owner.id, land);
  world.piracy = { havens: new Map([["haven-x", { id: "haven-x", crew: "Black Tide", landId: land.id, seaId: world.mesoRegions.find((region) => region.type === "sea")!.id, strength: 3, foundedYear: 0, raids: 0, loot: 0 }]]), nextNumber: 1 };
  for (let year = 1; year < 80 && !(world.events ?? []).some((event) => event.message.startsWith("Treasure fleet lost in ")); year++) {
    yearStep(world, year);
    colony.loyalty = 90;
    updateColonies(world);
  }
  assert((world.events ?? []).some((event) => event.message.startsWith("Treasure fleet lost in ")));
});

test("a settled colony receives a charter that matches its mother country", () => {
  const { world, land, owner } = scene();
  const colony = foundColony(world, owner.id, land);
  colony.foundedYear = -10;
  owner.character = { doctrine: "merchant", aggression: 0.2, cooperation: 0.9, innovation: 0.5, thrift: 0.9 };
  yearStep(world, 1);
  updateColonies(world);
  assert.equal(colony.charter, "company");
  assert(colony.level >= 2);
  const second = scene();
  const proprietary = foundColony(second.world, second.owner.id, second.land);
  proprietary.foundedYear = -10;
  second.owner.character = { doctrine: "guardian", aggression: 0.2, cooperation: 0.9, innovation: 0.5, thrift: 0.3 };
  yearStep(second.world, 1);
  updateColonies(second.world);
  assert.equal(proprietary.charter, "proprietary");
  assert(proprietary.autonomy >= 25);
});
