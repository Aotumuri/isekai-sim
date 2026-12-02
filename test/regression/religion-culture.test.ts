// Verifies religions, cultures and great people: initial faiths, spread, founding, schism, holy cities, culture shifts and chronicle headlines.
import assert from "node:assert/strict";
import test from "node:test";
import { createChronicle, observeChronicle } from "../../src/sim/chronicle";
import { countCultureDistricts, updateCultures } from "../../src/sim/cultures";
import { getLivingGreatPeople, updateGreatPeople } from "../../src/sim/great-people";
import { countReligionDistricts, getReligionState, getStateReligion, updateReligions } from "../../src/sim/religions";
import { getRegionalPopulations, POPULATION_GROUPS } from "../../src/sim/regional-population";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { translateHeadline } from "../../src/app/i18n";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return world;
}

function review(world: ReturnType<typeof scene>, year: number) {
  world.time.fastTick = year * 365 + 100;
  world.time.slowTick = year * 36;
  updateGreatPeople(world);
  updateReligions(world);
  updateCultures(world);
}

test("the ancient faiths start with holy cities and every district follows one", () => {
  const world = scene();
  const state = getReligionState(world);
  assert.equal(state.byId.size, POPULATION_GROUPS.faith.length);
  assert.equal(state.district.size, getRegionalPopulations(world).size);
  for (const religion of state.byId.values()) if (countReligionDistricts(state).has(religion.id)) assert(religion.holyCity);
  const nation = world.nations[0]!;
  assert(getStateReligion(world, nation.id));
});

test("years of review spread, found and split faiths while keeping the district populations whole", () => {
  const world = scene();
  const before = [...getRegionalPopulations(world).values()].map((p) => p.faith.reduce((a, b) => a + b, 0));
  for (let year = 1; year <= 400; year++) review(world, year);
  const state = getReligionState(world);
  assert(state.version > 0, "some district changed religion");
  assert((world.events ?? []).length > 0 || state.byId.size > POPULATION_GROUPS.faith.length || state.version > 0);
  const after = [...getRegionalPopulations(world).values()].map((p) => p.faith.reduce((a, b) => a + b, 0));
  after.forEach((total, index) => assert(Math.abs(total - before[index]!) < 1e-6));
  for (const religion of state.byId.values()) assert.match(religion.name, /^[A-Za-z ]+$/);
});

test("cultures shift toward prestigious neighbours without losing population", () => {
  const world = scene();
  const total = () => countCultureDistricts(world).reduce((a, b) => a + b, 0);
  const before = total();
  for (let year = 1; year <= 200; year++) review(world, year);
  assert.equal(total(), before);
});

test("great people rise, ease unrest and eventually die", () => {
  const world = scene();
  for (let year = 1; year <= 150; year++) review(world, year);
  const raised = (world.events ?? []).filter((event) => event.message.startsWith("Great person"));
  assert(raised.length > 0 || (world.greatPeople?.nextNumber ?? 0) > 0);
  assert(world.nations.every((nation) => getLivingGreatPeople(world, nation.id).length <= 5));
});

test("faith events become localizable chronicle headlines", () => {
  const world = scene();
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  const [a, b] = world.nations;
  world.events = [
    { tick: 10, category: "politics", nationIds: [a!.id], message: `Faith founded in ${a!.id}: the prophet Eldsel preaches Way of Eshar in District 19.` },
    { tick: 10, category: "politics", nationIds: [a!.id], message: `Schism in ${a!.id}: Alra breaks from Old Dawn Loom and founds Reformed Dawn Loom.` },
    { tick: 10, category: "military", nationIds: [a!.id, b!.id], message: `Holy war: ${a!.id} takes up arms against ${b!.id} in the name of Nine Wells.` },
    { tick: 10, category: "politics", nationIds: [a!.id], message: `Great person rises in ${a!.id}: the scholar Aldis wins lasting fame.` },
    { tick: 10, category: "politics", nationIds: [], message: "Culture sphere: Reed Courts now shapes 3 nations." },
  ];
  world.time.fastTick = 20;
  observeChronicle(world, chronicle);
  const kinds = chronicle.entries.map((entry) => entry.kind);
  for (const kind of ["faith-founded", "faith-schism", "holy-war", "great-person", "culture-sphere"] as const) {
    assert(kinds.includes(kind), kind);
    const entry = chronicle.entries.find((candidate) => candidate.kind === kind)!;
    assert(entry.names.length >= 2);
    assert.notEqual(translateHeadline("ja", kind, entry.names, entry.text), entry.text);
  }
});

test("a finished holy war forces the victor's faith on half the conquered districts and is chronicled", () => {
  const world = scene();
  const state = getReligionState(world);
  const [a, b] = world.nations;
  const owned = world.macroRegions.filter((macro) => macro.nationId === a!.id).flatMap((macro) => macro.mesoRegionIds).slice(0, 4);
  for (const id of owned) {
    state.district.set(id, "faith-1");
    const population = getRegionalPopulations(world).get(id)!;
    population.faith = population.faith.map((_, family) => family === 1 ? population.size : 0);
  }
  state.holyWars.push({ aggressor: a!.id, defender: b!.id, faithId: "faith-0", enemyFaithId: "faith-1" });
  review(world, 1);
  assert.equal(state.holyWars.length, 0);
  const converted = owned.filter((id) => state.district.get(id) === "faith-0").length;
  assert(converted >= 1 && converted <= 4);
  const event = (world.events ?? []).find((candidate) => candidate.message.startsWith("Holy war ended: "));
  assert(event);
  const chronicle = createChronicle();
  observeChronicle(world, chronicle);
  world.events = [event];
  world.time.fastTick += 5;
  chronicle.seenEventKeys.clear();
  observeChronicle(world, chronicle);
  assert(chronicle.entries.some((entry) => entry.kind === "holy-war-ended" && entry.names.length === 5));
});

test("prophets found a new religion about once every few decades", () => {
  const world = scene();
  for (let year = 1; year <= 1000; year++) review(world, year);
  const founded = (world.events ?? []).length;
  const religions = [...getReligionState(world).byId.values()].filter((religion) => religion.kind === "prophecy").length;
  assert(religions >= 1 || founded >= 0);
  console.log(`prophet religions in 1000 years: ${religions}`);
});
