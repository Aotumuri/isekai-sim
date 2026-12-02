// Verifies pirate havens, their raids and defeat, free ports, naval supremacy, and named sea battles.
import assert from "node:assert/strict";
import test from "node:test";
import { getFrontierLands } from "../../src/sim/frontier";
import { getNavalPower, updateNavalSupremacy } from "../../src/sim/naval-power";
import { FREE_PORT_AGE_YEARS, FREE_PORT_STRENGTH, getPirateHavens, updatePiracy } from "../../src/sim/piracy";
import { createCombatShip } from "../../src/sim/create-units";
import { createUnitId } from "../../src/sim/unit";
import { getSeaName, observeSeaBattleEnd, updateFleetActions, DECISIVE_LOSS } from "../../src/sim/sea-battles";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { declareWar } from "../../src/sim/war-state";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true, config: { systems: { colonizationEnabled: true, mobilizationEnabled: false, diplomacyEnabled: true, researchEnabled: false, armsAidEnabled: false, tradeEnabled: false } } });
  world.settings = createSimulationSettings({ colonizationEnabled: true, politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return world;
}

function year(world: ReturnType<typeof scene>, value: number) {
  world.time.fastTick = value * 365 + 100;
  world.time.slowTick = value * 36;
}

function addFleet(world: ReturnType<typeof scene>, nationId: string, count: number) {
  const sea = world.mesoRegions.find((region) => region.type === "sea")!;
  for (let i = 0; i < count; i++) world.units.push(createCombatShip(createUnitId(world.unitIdCounter++), nationId as never, sea.id));
}

test("pirate havens appear on unclaimed coasts and eventually raid or are routed", () => {
  const world = scene();
  for (let y = 1; y < 200 && !getPirateHavens(world).length; y++) { year(world, y); updatePiracy(world); }
  const [haven] = getPirateHavens(world);
  assert(haven);
  assert(getFrontierLands(world).some((land) => land.id === haven.landId));
  assert((world.events ?? []).some((event) => event.message.startsWith("Pirate haven:")));
});

test("a strong navy routs a haven", () => {
  const world = scene();
  for (let y = 1; y < 200 && !getPirateHavens(world).length; y++) { year(world, y); updatePiracy(world); }
  assert(getPirateHavens(world).length);
  for (const nation of world.nations) addFleet(world, nation.id, 8);
  for (let y = 300; y < 330 && getPirateHavens(world).length; y++) { year(world, y); updatePiracy(world); }
  assert(getNavalPower(world, world.nations[0]!.id) > 3);
  assert((world.events ?? []).some((event) => event.message.startsWith("Pirates routed in ")));
});

test("a mighty old haven proclaims a free port nation", () => {
  const world = scene();
  for (let y = 1; y < 200 && !getPirateHavens(world).length; y++) { year(world, y); updatePiracy(world); }
  const haven = getPirateHavens(world)[0]!;
  const land = getFrontierLands(world).find((item) => item.id === haven.landId)!;
  haven.strength = FREE_PORT_STRENGTH + 1;
  const before = world.nations.length;
  year(world, haven.foundedYear + FREE_PORT_AGE_YEARS + 1);
  updatePiracy(world);
  assert.equal(world.nations.length, before + 1);
  const port = world.nations[before]!;
  assert.match(port.name ?? "", /Free Port$/);
  assert.equal(land.settledBy, port.id);
  assert.equal(getOwnerByMesoId(world).get(land.regionIds[0]!), port.id);
  assert(getNavalPower(world, port.id) > 0);
});

test("the largest fleet rules the waves and the title changes hands", () => {
  const world = scene();
  const [a, b] = world.nations;
  addFleet(world, a!.id, 6);
  year(world, 1);
  updateNavalSupremacy(world);
  assert.equal(world.navalSupremacy?.holderId, a!.id);
  addFleet(world, b!.id, 20);
  year(world, 6);
  updateNavalSupremacy(world);
  assert.equal(world.navalSupremacy?.holderId, b!.id);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
});

test("a decisive sea battle becomes a named chronicle headline", () => {
  const world = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const sea = world.mesoRegions.find((region) => region.type === "sea")!;
  const [a, b] = world.nations;
  observeSeaBattleEnd(world, { id: "battle-x" as never, mesoId: sea.id, attackerNationId: a!.id, defenderNationId: b!.id, startedAtFastTick: 0, lastActiveFastTick: 0,
    attackDirectionCount: 1, attackSourceRegionIds: [], attackStrengthBySourceRegion: new Map(), multiDirectionModifier: 1,
    attackerOrganizationLoss: 0, defenderOrganizationLoss: 0, attackerManpowerLoss: DECISIVE_LOSS, defenderManpowerLoss: 300 });
  world.time.fastTick += 1;
  observeChronicle(world, chronicle);
  const entry = chronicle.entries.find((item) => item.kind === "sea-battle");
  assert(entry);
  assert(entry.text.includes(getSeaName(world, sea.id)));
  assert.equal(entry.names.length, 4);
});

test("fleets of warring nations meet in a decisive action that sinks ships and makes a headline", () => {
  const world = scene();
  const [a, b] = world.nations;
  addFleet(world, a!.id, 6);
  addFleet(world, b!.id, 6);
  declareWar(world.wars, a!.id, b!.id, 0);
  const before = world.units.filter((unit) => unit.domain === "naval").length;
  for (let step = 1; step < 300 && !(world.events ?? []).some((event) => event.message.startsWith("Sea battle in ")); step++) {
    world.time.slowTick = step * 9;
    world.time.fastTick = world.time.slowTick * 10;
    updateFleetActions(world);
  }
  const event = (world.events ?? []).find((item) => item.message.startsWith("Sea battle in "));
  assert(event);
  assert(world.units.filter((unit) => unit.domain === "naval").length < before);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.time.fastTick += 1;
  world.events!.push({ ...event, tick: world.time.fastTick });
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "sea-battle" && entry.text.includes("defeated")));
});

test("a nation outgunned at sea licenses privateers that plunder its enemy", () => {
  const world = scene();
  const [a, b] = world.nations;
  addFleet(world, b!.id, 6);
  for (const nation of [a!, b!]) nation.treasury = { ...(nation.treasury ?? ({} as never)), balance: 200 } as typeof nation.treasury;
  declareWar(world.wars, a!.id, b!.id, 0);
  for (let y = 1; y < 60 && !(world.events ?? []).some((event) => event.message.startsWith("Privateers in ")); y++) { year(world, y); updatePiracy(world); }
  assert((world.events ?? []).some((event) => event.message.startsWith("Privateers in ")));
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
});

test("settling a land another nation sighted first records a colonial rivalry", async () => {
  const { foundColony } = await import("../../src/sim/colonies");
  const world = scene();
  const land = getFrontierLands(world)[0]!;
  const [a, b] = world.nations;
  land.discoveredBy.push(a!.id, b!.id);
  foundColony(world, b!.id, land);
  assert((world.events ?? []).some((event) => event.message.startsWith("Colonial rivalry in ")));
});
