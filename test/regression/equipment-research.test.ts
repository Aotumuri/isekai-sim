import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { updateSupplyAssessment } from "../../src/sim/supply-assessment";
import { EQUIPMENT_FAMILIES, getResearchPortfolio, getNationalDesign, getNationalResearchSummary, updateResearch,
  FAMILY_RESEARCH_BRANCHES, getResearchCost, emptyResearchLevels, designFromResearch, cargoCapacityMultiplier, getResearchPriorities } from "../../src/sim/research";
function scene() {
  const world = createSocietyWorld(), nation = world.nations[0]!;
  nation.resources.steel = nation.resources.weapons = 1000; nation.resources.fuel = 100; updateSupplyAssessment(world);
  return { world, nation };
}
test("equipment programs have independent levels, progress, focus and priorities", () => {
  const { world, nation } = scene();
  for (const family of EQUIPMENT_FAMILIES) getResearchPortfolio(world, nation.id, family).priority = "paused";
  const tank = getResearchPortfolio(world, nation.id, "Tank"); tank.priority = "high"; tank.focus = "mobility";
  tank.progress.mobility = getResearchCost(tank, "mobility") - 0.001;
  updateResearch(world);
  assert.equal(tank.levels.mobility, 1); assert(tank.lastScience > 0);
  for (const family of ["Infantry", "CombatShip", "TransportShip"] as const) {
    const program = getResearchPortfolio(world, nation.id, family);
    assert.equal(program.lastScience, 0); assert.equal(program.levels.mobility, 0); assert.equal(program.totalScience, 0);
    assert.equal(getNationalDesign(world, nation.id, family).mobility, 1);
  }
  assert(getNationalDesign(world, nation.id, "Tank").mobility! > 1);
});
test("all equipment programs divide one national science budget and pauses preserve work", () => {
  const first = scene(), second = scene();
  for (const family of EQUIPMENT_FAMILIES) {
    getResearchPortfolio(first.world, first.nation.id, family).priority = family === "Infantry" ? "high" : "paused";
    getResearchPortfolio(second.world, second.nation.id, family).priority = "normal";
  }
  updateResearch(first.world); updateResearch(second.world);
  assert.equal(first.nation.resources.steel, second.nation.resources.steel);
  assert.equal(first.nation.resources.weapons, second.nation.resources.weapons);
  assert(Math.abs(getNationalResearchSummary(first.world, first.nation.id).lastScience - getNationalResearchSummary(second.world, second.nation.id).lastScience) < 1e-9);
  const infantry = getResearchPortfolio(first.world, first.nation.id); const before = infantry.progress.firepower;
  infantry.priority = "paused"; first.world.time.slowTick++; updateResearch(first.world);
  assert.equal(infantry.progress.firepower, before); assert.equal(infantry.lastScience, 0);
});
test("family-specific upgrades have real benefits, costs and compensating research", () => {
  const { nation } = scene();
  const tank = designFromResearch(nation.id, { ...emptyResearchLevels(), armor: 6, mobility: 6 }, "Tank");
  assert(tank.armor! > 1 && tank.mobility! > 1 && tank.weaponCost > 1 && tank.fuelUse > 1 && tank.reliability < 1);
  const mature = designFromResearch(nation.id, { ...tank.levels, materials: 6, fuel: 6, reliability: 6 }, "Tank");
  assert(mature.weaponCost < tank.weaponCost && mature.fuelUse < tank.fuelUse && mature.reliability > tank.reliability);
  const gun = designFromResearch(nation.id, { ...emptyResearchLevels(), handling: 6, armor: 10, capacity: 10 }, "Infantry");
  assert(gun.handling! > 1 && gun.recovery > 1); assert.equal(gun.armor, 1); assert.equal(gun.capacity, 1);
  const ship = designFromResearch(nation.id, { ...emptyResearchLevels(), firepower: 5, armor: 5, mobility: 5 }, "CombatShip");
  assert(ship.firepower > 1 && ship.armor! > 1 && ship.mobility! > 1);
});
test("transport payload has strictly diminishing gains and a bounded late-game ceiling", () => {
  let previousGain = Infinity;
  for (let level = 1; level <= 100; level++) {
    const gain = cargoCapacityMultiplier(level) - cargoCapacityMultiplier(level - 1);
    assert(gain > 0 && gain < previousGain); previousGain = gain;
  }
  assert(cargoCapacityMultiplier(10) < 2.6);
  assert(cargoCapacityMultiplier(100000) > cargoCapacityMultiplier(100));
  assert(cargoCapacityMultiplier(100000) < 3.6);
  assert.equal(cargoCapacityMultiplier(NaN), 1);
});
test("branch focus is restricted to the selected equipment class", () => {
  const { world, nation } = scene();
  const tank = getResearchPortfolio(world, nation.id, "Tank"); tank.focus = "armor";
  const weights = getResearchPriorities(world, nation.id, "Tank"); assert(weights.armor > weights.firepower);
  assert.equal(getResearchPriorities(world, nation.id, "Infantry").armor, 0);
  assert.equal(getResearchPriorities(world, nation.id, "TransportShip").firepower, 0);
});

test("legacy unified technology migrates once and then separates without sharing mutable levels", () => {
  const { world, nation } = scene();
  const legacy = getResearchPortfolio(world, nation.id);
  legacy.levels.firepower = 4; legacy.levels.fuel = 3; legacy.progress.reliability = 12; delete legacy.programs;
  const tank = getResearchPortfolio(world, nation.id, "Tank"), ship = getResearchPortfolio(world, nation.id, "CombatShip");
  assert.equal(tank.levels.firepower, 4); assert.equal(tank.levels.fuel, 3); assert.equal(ship.levels.firepower, 4);
  assert.equal(tank.progress.reliability, 12);
  tank.levels.firepower = 5; assert.equal(ship.levels.firepower, 4); assert.equal(legacy.levels.firepower, 4);
  assert.equal(getResearchPortfolio(world, nation.id).levels.fuel, 0);
});

test("recognized exile governments retain separate research programs while work pauses", async () => {
  const { createExileWorld } = await import("../helpers/exile-world");
  const { updateSurrender } = await import("../../src/sim/surrender");
  const { world, a } = createExileWorld();
  const tank = getResearchPortfolio(world, a.id, "Tank"); tank.levels.armor = 5; tank.progress.mobility = 20;
  updateSurrender(world); updateResearch(world);
  assert.equal(getResearchPortfolio(world, a.id, "Tank"), tank);
  assert.equal(tank.levels.armor, 5); assert.equal(tank.progress.mobility, 20);
  assert.equal(tank.status, "government in exile"); assert.equal(tank.lastScience, 0);
});

test("a prototype material shortage pauses only the affected program", () => {
  const { world, nation } = scene();
  Object.assign(nation.resources, { copper: 10, rubber: 0, tungsten: 10 });
  const tank = getResearchPortfolio(world, nation.id, "Tank");
  const infantry = getResearchPortfolio(world, nation.id);
  updateResearch(world);
  assert.equal(tank.status, "saving resources");
  assert(infantry.lastScience > 0);
  assert(nation.resources.copper! < 10);

  nation.resources.rubber = 10;
  world.time.slowTick++;
  updateResearch(world);
  assert(tank.lastScience > 0);
  assert(nation.resources.rubber < 10);
  assert(nation.resources.fuel < 100);
});

test("advanced designs retain raw levels and bound equipment modifiers across every family", () => {
  const { nation } = scene();
  for (const family of EQUIPMENT_FAMILIES) for (const level of [10, 11, 20, 50, 100, Number.MAX_SAFE_INTEGER]) {
    const levels = emptyResearchLevels();
    const branches = FAMILY_RESEARCH_BRANCHES[family];
    for (const branch of branches) levels[branch] = level;
    const design = designFromResearch(nation.id, levels, family);
    assert.deepEqual(design.levels, levels);
    assert.equal(design.generation, level * branches.length);
    assert(design.firepower >= 1 && design.firepower <= 2.2);
    assert(design.armor! >= 1 && design.armor! <= 2.1);
    assert(design.mobility! >= 0.75 && design.mobility! <= 1.50);
    assert(design.reliability >= 0.72 && design.reliability <= 1.28);
    assert(design.capacity! >= 1 && design.capacity! < 3.6);
    assert(design.fuelUse >= 0.45 && design.fuelUse <= 2.05);
    assert(design.recovery >= 1 && design.recovery <= 1.8);
    for (const cost of [design.steelCost, design.weaponCost]) assert(cost >= 0.50 && cost <= 2.85);
  }
});

test("advanced development improves the intended stat with smaller marginal gains", () => {
  const { nation } = scene();
  const tank = (level: number) => designFromResearch(nation.id,
    { ...emptyResearchLevels(), firepower: level, armor: level, mobility: level }, "Tank");
  const early = tank(5), next = tank(6), late = tank(99), advanced = tank(100);
  assert.equal(early.firepower, 1.3);
  for (const key of ["firepower", "armor", "mobility", "fuelUse", "weaponCost"] as const) {
    const earlyGain = next[key]! - early[key]!, lateGain = advanced[key]! - late[key]!;
    assert(lateGain > 0 && lateGain < earlyGain, key);
  }
  for (const [branch, stat, direction] of [
    ["reliability", "reliability", 1], ["logistics", "recovery", 1],
    ["production", "weaponCost", -1], ["materials", "steelCost", -1], ["fuel", "fuelUse", -1],
  ] as const) {
    const prior = designFromResearch(nation.id, { ...emptyResearchLevels(), [branch]: 99 }, "Tank");
    const current = designFromResearch(nation.id, { ...emptyResearchLevels(), [branch]: 100 }, "Tank");
    assert((current[stat] - prior[stat]) * direction > 0, branch);
  }
});

test("a research pact raises national science output by a fifth", async () => {
  const { getRelation, proposeTreaty, getDiplomacyState } = await import("../../src/sim/diplomacy");
  const plain = scene(), pact = scene();
  const partner = pact.world.nations[1]!;
  const relation = getRelation(pact.world, pact.nation.id, partner.id);
  relation.opinion = 80; relation.trust = 80;
  getDiplomacyState(pact.world).influenceByNationId.set(pact.nation.id, 100);
  assert(proposeTreaty(pact.world, pact.nation.id, partner.id, "research"));
  updateResearch(plain.world); updateResearch(pact.world);
  const base = getNationalResearchSummary(plain.world, plain.nation.id).lastScience;
  assert(base > 0);
  assert(Math.abs(getNationalResearchSummary(pact.world, pact.nation.id).lastScience / base - 1.2) < 1e-9);
});

test("technology diffusion boosts only nations that trail the research leader", async () => {
  const { getDiffusionBonus, DIFFUSION_BONUS_LIMIT } = await import("../../src/sim/research");
  const { world, nation } = scene();
  const other = world.nations[1]!;
  getResearchPortfolio(world, other.id).levels.firepower = 10;
  getResearchPortfolio(world, nation.id).levels.firepower = 7;
  world.research!.leaderLevelTotal = 10;
  assert(Math.abs(getDiffusionBonus(world, nation.id) - 0.06) < 1e-9);
  assert.equal(getDiffusionBonus(world, other.id), 0);
  getResearchPortfolio(world, nation.id).levels.firepower = 0;
  world.research!.leaderLevelTotal = 100;
  assert.equal(getDiffusionBonus(world, nation.id), DIFFUSION_BONUS_LIMIT);
});

test("a nation's research specialty is its strongest branch of at least level 3", async () => {
  const { getResearchSpecialty } = await import("../../src/sim/research");
  const world = createSocietyWorld();
  const id = world.nations[0]!.id;
  assert.equal(getResearchSpecialty(world, id), null);
  const root = getResearchPortfolio(world, id);
  root.levels.firepower = 2;
  assert.equal(getResearchSpecialty(world, id), null);
  root.levels.handling = 4;
  assert.deepEqual(getResearchSpecialty(world, id), { branch: "handling", family: "Infantry", level: 4 });
});

test("a branch favored by the doctrine advances faster than an unfavored one", async () => {
  const { hasDoctrineAffinity, DOCTRINE_PREFERRED_BRANCHES } = await import("../../src/sim/research");
  const { getNationCharacter } = await import("../../src/sim/nation-character");
  const world = createSocietyWorld();
  const id = world.nations[0]!.id;
  const favored = DOCTRINE_PREFERRED_BRANCHES[getNationCharacter(world, id).doctrine][0]!;
  assert.equal(hasDoctrineAffinity(world, id, favored), true);
  assert.equal(hasDoctrineAffinity(world, id, "capacity") && hasDoctrineAffinity(world, id, "fuel") && hasDoctrineAffinity(world, id, "logistics") && hasDoctrineAffinity(world, id, "firepower"), false);
});
