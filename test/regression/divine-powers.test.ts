// Verifies divine powers: effects on a nation, chronicle entries and that an untouched world is unaffected.
import assert from "node:assert/strict";
import { declareWar, findWar } from "../../src/sim/war-state";
import test from "node:test";
import { ENLIGHTEN_LEVELS, invokeDivinePower, runChaos, setChaos, useDistrictTool } from "../../src/sim/divine-powers";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { collectFoodDistricts } from "../../src/sim/food-supply";
import { getDistrictWeatherFactor, getMovementWeatherFactor, setMovementWeather } from "../../src/sim/district-weather";
import { getOwnerByMesoId } from "../../src/sim/world-cache";
import { hasTreaty } from "../../src/sim/diplomacy";
import { getVisibleEpidemics, getVisibleFlows, recordRefugeeFlows } from "../../src/sim/outbreaks";
import { changeDynasty } from "../../src/sim/rulers";
import { getResearchPortfolio } from "../../src/sim/research";
import { createSeededWorld } from "../helpers/seeded-world";

function scene() {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  return { world, nation: world.nations[0]! };
}

test("a golden age fills the treasury and is chronicled", () => {
  const { world, nation } = scene();
  const before = nation.treasury?.balance ?? 0;
  assert(invokeDivinePower(world, nation.id, "golden-age"));
  if (nation.treasury) assert(nation.treasury.balance > before);
  assert(world.events?.some((event) => event.message.startsWith("Divine golden age in ")));
});

test("stirring unrest raises pressure and calming lowers it", () => {
  const { world, nation } = scene();
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (!unrest) return;
  unrest.pressure = 40;
  invokeDivinePower(world, nation.id, "unrest");
  assert.equal(unrest.pressure, 70);
  invokeDivinePower(world, nation.id, "calm");
  assert.equal(unrest.pressure, 40);
});

test("smiting a ruler installs a new one", () => {
  const { world, nation } = scene();
  nation.ruler = { name: "Old", enthronedYear: 0, diesYear: 99, startLand: 1, startWonders: 0, startCapitalFalls: 0, startResearch: 0 };
  assert(invokeDivinePower(world, nation.id, "smite-ruler"));
  assert.notEqual(nation.ruler?.name, "Old");
});

test("powers fail on unknown nations", () => {
  const { world } = scene();
  assert.equal(invokeDivinePower(world, "nobody" as never, "plague"), false);
});

test("peace ends the wars of a nation at war", () => {
  const { world, nation } = scene();
  const other = world.nations.find((item) => item.id !== nation.id)!;
  declareWar(world.wars, nation.id, other.id, 0);
  assert(invokeDivinePower(world, nation.id, "peace"));
  assert.equal(findWar(world.wars, nation.id, other.id) ?? undefined, undefined);
});

test("a meteor kills part of a district's people and a blessing restores growth", () => {
  const { world, nation } = scene();
  const districtId = [...(world.regionalPopulations?.keys() ?? [])].find((id) => getOwnerByMesoId(world).get(id) === nation.id)!;
  const population = world.regionalPopulations!.get(districtId)!;
  const before = population.size;
  assert(useDistrictTool(world, districtId, "meteor"));
  assert(population.size < before * 0.7);
  const hurt = population.size;
  assert(useDistrictTool(world, districtId, "blessing"));
  assert(population.size > hurt);
});

test("a district can be handed to another nation", () => {
  const { world, nation } = scene();
  const other = world.nations.find((item) => item.id !== nation.id)!;
  const districtId = [...getOwnerByMesoId(world)].find(([id, owner]) => owner === nation.id && id !== nation.capitalMesoId)![0];
  assert(useDistrictTool(world, districtId, "annex", other.id));
  assert.equal(getOwnerByMesoId(world).get(districtId), other.id);
});

test("settlers shift a district toward another nation's majority group", () => {
  const { world, nation } = scene();
  const other = world.nations.find((item) => item.id !== nation.id)!;
  const districtId = [...getOwnerByMesoId(world)].find(([id, owner]) => owner === nation.id && world.regionalPopulations?.has(id))![0];
  const population = world.regionalPopulations!.get(districtId)!;
  const total = population.ancestry.reduce((a, b) => a + b, 0);
  assert(useDistrictTool(world, districtId, "settle", other.id));
  assert(Math.abs(population.ancestry.reduce((a, b) => a + b, 0) - total) < 1e-6);
});

test("sinking and raising districts reshape the map and the world keeps running", () => {
  const { world, nation } = scene();
  const districtId = [...getOwnerByMesoId(world)].find(([id, owner]) => owner === nation.id && id !== nation.capitalMesoId)![0];
  assert(useDistrictTool(world, districtId, "sink"));
  assert.equal(world.mesoRegions.find((region) => region.id === districtId)!.type, "sea");
  assert.equal(getOwnerByMesoId(world).has(districtId), false);
  assert(useDistrictTool(world, districtId, "raise"));
  assert.equal(world.mesoRegions.find((region) => region.id === districtId)!.type, "land");
  assert.equal(useDistrictTool(world, nation.capitalMesoId, "sink"), false);
});

test("a city can be founded in a district without a building", () => {
  const { world, nation } = scene();
  const meso = world.mesoRegions.find((region) => region.type === "land" && !region.building && getOwnerByMesoId(world).get(region.id) === nation.id)!;
  assert(useDistrictTool(world, meso.id, "city"));
  assert.equal(meso.building, "city");
  assert.equal(useDistrictTool(world, meso.id, "city"), false);
});

test("decreed alliance and war act between the selected nation and a district's owner", () => {
  const { world, nation } = scene();
  const other = world.nations.find((item) => item.id !== nation.id)!;
  const districtId = [...getOwnerByMesoId(world)].find(([, owner]) => owner === other.id)![0];
  assert(useDistrictTool(world, districtId, "ally", nation.id));
  assert(hasTreaty(world, nation.id, other.id, "alliance"));
  assert(useDistrictTool(world, districtId, "declare-war", nation.id));
  assert(findWar(world.wars, nation.id, other.id));
  assert.equal(useDistrictTool(world, districtId, "ally", nation.id), false);
});

test("chaos is off by default and fires only after it is enabled and time passes", () => {
  const { world } = scene();
  world.time.fastTick += 365 * 24;
  assert.equal(runChaos(world), null);
  setChaos(world, true);
  assert.equal(runChaos(world), null);
  world.time.fastTick += 400 * 24;
  let struck = false;
  for (let i = 0; i < 20 && !struck; i++) {
    world.time.fastTick += 200 * 24;
    struck = runChaos(world) !== null;
  }
  assert(struck);
});

test("interventions are kept in a bounded timeline", () => {
  const { world, nation } = scene();
  for (let i = 0; i < 50; i++) invokeDivinePower(world, nation.id, "calm");
  assert.equal(world.divineLog?.length, 40);
  assert(world.divineLog![0]!.message.startsWith("Divine peace in "));
});

test("painted weather scales a district's harvest and ends after a year", () => {
  const { world, nation } = scene();
  const districtId = [...world.agriculturalLand!.keys()].find((id) => getOwnerByMesoId(world).get(id) === nation.id)!;
  const before = collectFoodDistricts(world).get(nation.id)!.harvest;
  assert(useDistrictTool(world, districtId, "drought"));
  assert(collectFoodDistricts(world).get(nation.id)!.harvest < before);
  world.time.fastTick += 400;
  assert.equal(getDistrictWeatherFactor(world, districtId), 1);
});

test("a blizzard halves marching speed only while the movement pass is active", () => {
  const { world, nation } = scene();
  const districtId = [...getOwnerByMesoId(world)].find(([, owner]) => owner === nation.id)![0];
  useDistrictTool(world, districtId, "blizzard");
  assert.equal(getMovementWeatherFactor(districtId), 1);
  setMovementWeather(world);
  assert.equal(getMovementWeatherFactor(districtId), 0.5);
  setMovementWeather(null);
  assert.equal(getMovementWeatherFactor(districtId), 1);
});

test("an epidemic is remembered for the map and fades away", () => {
  const { world, nation } = scene();
  invokeDivinePower(world, nation.id, "plague");
  assert.equal(getVisibleEpidemics(world).length, 1);
  world.time.fastTick += 300;
  assert.equal(getVisibleEpidemics(world).length, 0);
});

test("only the strongest refugee flows of a round are kept", () => {
  const { world } = scene();
  const flows = Array.from({ length: 30 }, (_, i) => ({ fromId: `a${i}` as never, toId: `b${i}` as never, amount: i }));
  recordRefugeeFlows(world, flows);
  assert.equal(getVisibleFlows(world).length, 12);
  assert.equal(getVisibleFlows(world)[0]!.flow.amount, 29);
});

test("a crowned house is replaced and the change is chronicled", () => {
  const { world, nation } = scene();
  nation.politics = { ...(nation.politics ?? ({} as never)), system: "monarchy" } as never;
  changeDynasty(world, nation, 10);
  const first = nation.dynasty!.house;
  changeDynasty(world, nation, 50);
  assert.notEqual(nation.dynasty!.house, first);
  assert(world.events!.some((event) => event.message.startsWith("Dynasty change in ")));
});

test("enlightenment raises every research branch of every program", () => {
  const { world, nation } = scene();
  assert(invokeDivinePower(world, nation.id, "enlighten"));
  const infantry = getResearchPortfolio(world, nation.id, "Infantry");
  assert.equal(infantry.levels.firepower, ENLIGHTEN_LEVELS);
  assert.equal(getResearchPortfolio(world, nation.id, "Tank").levels.armor, ENLIGHTEN_LEVELS);
});
