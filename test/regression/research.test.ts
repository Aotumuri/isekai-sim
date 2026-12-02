import assert from "node:assert/strict";
import test from "node:test";
import { designFromResearch, emptyResearchLevels, getResearchCost, getResearchPortfolio, getResearchPriorities,
  getResearchState, FAMILY_RESEARCH_BRANCHES, EQUIPMENT_FAMILIES, getEquipmentResearchPriorities, updateResearch } from "../../src/sim/research";
import { updateSupplyAssessment } from "../../src/sim/supply-assessment";
import { createSocietyWorld } from "../helpers/society-world";

function fundedWorld() {
  const world = createSocietyWorld();
  const nation = world.nations[0]!;
  nation.resources.steel = 1000; nation.resources.weapons = 1000;
  updateSupplyAssessment(world);
  return { world, nation, portfolio: getResearchPortfolio(world, nation.id) };
}

test("research spends real resources, preserves parallel progress and completes incremental projects", () => {
  const { world, nation, portfolio } = fundedWorld();
  portfolio.focus = "firepower";
  portfolio.progress.firepower = getResearchCost(portfolio, "firepower") - 0.001;
  const before = { ...nation.resources };
  updateResearch(world);
  assert.equal(portfolio.levels.firepower, 1);
  assert(portfolio.progress.reliability > 0);
  assert(nation.resources.steel < before.steel && nation.resources.weapons < before.weapons);
  assert(Math.abs(before.steel - nation.resources.steel - getResearchState(world).steelSpent) < 1e-8);
  const progress = portfolio.totalScience;
  updateResearch(world);
  assert.equal(portfolio.totalScience, progress);
});

test("research pauses without a budget and when disabled, then resumes an old complete program at level 10", () => {
  const { world, nation, portfolio } = fundedWorld();
  nation.resources.steel = 0; nation.resources.weapons = 0;
  updateResearch(world);
  assert.equal(portfolio.status, "saving resources");
  assert.equal(portfolio.totalScience, 0);
  world.time.slowTick += 1; world.settings!.researchEnabled = false;
  nation.resources.steel = 1000; nation.resources.weapons = 1000;
  updateResearch(world);
  assert.equal(portfolio.totalScience, 0);
  world.settings!.researchEnabled = true;
  for (const family of EQUIPMENT_FAMILIES) for (const branch of FAMILY_RESEARCH_BRANCHES[family]) {
    getResearchPortfolio(world, nation.id, family).levels[branch] = 10;
  }
  portfolio.status = "complete";
  portfolio.progress.firepower = getResearchCost(portfolio, "firepower") - 0.001;
  assert(getEquipmentResearchPriorities(world, nation.id).Infantry > 0);
  updateResearch(world);
  assert.equal(portfolio.status, "researching");
  assert.equal(portfolio.levels.firepower, 11);
  assert(nation.resources.steel < 1000);
  assert(getResearchPriorities(world, nation.id).firepower > 0);
  assert.equal(getResearchPriorities(world, nation.id).armor, 0);
});

test("firepower carries resource and reliability penalties that other research can offset", () => {
  const { nation } = fundedWorld();
  const heavy = designFromResearch(nation.id, { ...emptyResearchLevels(), firepower: 8 }, "Tank");
  const mature = designFromResearch(nation.id, { ...emptyResearchLevels(), firepower: 8, reliability: 8, materials: 8, fuel: 8 }, "Tank");
  assert(heavy.firepower > 1 && heavy.weaponCost > 1 && heavy.fuelUse > 1 && heavy.reliability < 1);
  assert.equal(mature.firepower, heavy.firepower);
  assert(mature.reliability > heavy.reliability && mature.weaponCost < heavy.weaponCost && mature.fuelUse < heavy.fuelUse);
});

test("national doctrine, shortages and manual focus change research priorities", () => {
  const { world, nation, portfolio } = fundedWorld();
  nation.character = { doctrine: "merchant", aggression: 0.25, cooperation: 0.9, innovation: 0.5, thrift: 0.85 };
  const merchant = getResearchPriorities(world, nation.id);
  nation.character.doctrine = "guardian";
  const guardian = getResearchPriorities(world, nation.id);
  assert(merchant.production > guardian.production);
  assert(guardian.reliability > merchant.reliability);
  const beforeFuel = getResearchPriorities(world, nation.id, "Tank").fuel;
  nation.resourceFlow.delta.fuel = -10;
  assert(getResearchPriorities(world, nation.id, "Tank").fuel > beforeFuel);
  portfolio.focus = "firepower";
  assert(getResearchPriorities(world, nation.id).firepower > guardian.firepower);
});

test("the military economy reserves enough steel for research instead of consuming the entire science budget", async () => {
  const { updateProduction } = await import("../../src/sim/production");
  const { world, nation, portfolio } = fundedWorld();
  nation.resources.steel = 10;
  nation.resources.weapons = 20;
  nation.resources.copper = 10;
  nation.nextUnitProductionTick = Infinity;
  updateProduction(world);
  const scienceStock = nation.resources.steel;
  assert(scienceStock >= 8);
  updateResearch(world);
  assert.equal(portfolio.status, "researching");
  assert(nation.resources.steel < scienceStock);
});

test("projects retain early costs and become progressively more expensive", () => {
  const { portfolio } = fundedWorld();
  let previousCost = 0, previousIncrease = 0;
  for (let level = 0; level <= 100; level++) {
    portfolio.levels.firepower = level;
    const cost = getResearchCost(portfolio, "firepower");
    if (level <= 10) assert.equal(cost, 45 + 38 * level);
    assert(Number.isFinite(cost) && cost > previousCost);
    if (level > 10) assert(cost - previousCost > previousIncrease);
    previousIncrease = cost - previousCost;
    previousCost = cost;
  }
});

test("unaffordable prototypes yield unused science to feasible enabled programs without waiving inputs", () => {
  function run(planningEnabled: boolean, copper: number) {
    const { world, nation } = fundedWorld();
    world.settings!.economicPlanningEnabled = planningEnabled;
    nation.resources.fuel = 0;
    nation.resources.copper = copper;
    const tank = getResearchPortfolio(world, nation.id, "Tank");
    const infantry = getResearchPortfolio(world, nation.id, "Infantry");
    for (const family of EQUIPMENT_FAMILIES) getResearchPortfolio(world, nation.id, family).priority = "paused";
    tank.priority = "high";
    infantry.priority = "normal";
    const before = { ...nation.resources };
    updateResearch(world);
    assert.equal(tank.lastScience, 0);
    assert.equal(tank.status, "saving resources");
    assert.equal(nation.resources.fuel, 0);
    assert(Math.abs(nation.resources.steel - before.steel + infantry.lastScience * 0.4) < 1e-8);
    assert(Math.abs(nation.resources.weapons - before.weapons + infantry.lastScience * 0.2) < 1e-8);
    assert(Math.abs(nation.resources.copper! - copper + infantry.lastScience * 0.25) < 1e-8);
    return infantry.totalScience;
  }
  const legacyShare = run(false, 20);
  assert(legacyShare > 0);
  assert(Math.abs(run(true, 20) - legacyShare * 5) < 1e-8);
  assert.equal(run(true, 2), 0);
});

test("scholars advance the leading program even when the nation has no prototype materials", () => {
  const { world, nation, portfolio } = fundedWorld();
  nation.resources.steel = 0; nation.resources.weapons = 0;
  updateResearch(world);
  assert.equal(portfolio.totalScience, 0);
  assert.ok(Object.values(portfolio.progress).some((value) => value > 0));
});
