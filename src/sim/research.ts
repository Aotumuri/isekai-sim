import { countResearchPartners } from "./diplomacy";
import { getWeatherYear, hasBreakthrough } from "./harvest-weather";
import { changeResource } from "./international-trade";
import { getPrototypeMaterialRates, prototypeScienceLimit } from "./research-materials";
import { effectiveResearchLevel, lateResearchCost, limitEquipmentStat } from "./research-progression";
import { spendTreasury } from "./treasury";
import { buildWarAdjacency, type WarAdjacency } from "./war-state";
import type { NationId } from "../worldgen/nation";
import type { UnitType } from "./unit";
import { getNationCharacter, type NationalDoctrine } from "./nation-character";
import { isNationActive, isNationPresent } from "./nation-active";
import type { NationResources, NationRuntime } from "./nation-runtime";
import { getManualGovernmentId } from "./player-nation";
import { isNationRegionSupplied } from "./supply-assessment";
import { recordSimulationEvent } from "./simulation-settings";
import { getCityTargetsByNation, getPortTargetsByNation } from "./world-cache";
import type { WorldState } from "./world-state";

export const EQUIPMENT_FAMILIES = ["Infantry", "Tank", "CombatShip", "TransportShip"] as const satisfies readonly UnitType[];
export type EquipmentFamily = typeof EQUIPMENT_FAMILIES[number];
export const EQUIPMENT_FAMILY_NAMES: Record<EquipmentFamily, string> = { Infantry: "Small arms", Tank: "Tanks", CombatShip: "Warships", TransportShip: "Transport ships" };
export const RESEARCH_BRANCHES = ["firepower", "reliability", "materials", "fuel", "logistics", "production", "armor", "mobility", "handling", "capacity"] as const;
export type ResearchBranch = typeof RESEARCH_BRANCHES[number];
export type ResearchLevels = Record<ResearchBranch, number>;
export const FAMILY_RESEARCH_BRANCHES: Record<EquipmentFamily, readonly ResearchBranch[]> = {
  Infantry: ["firepower", "handling", "reliability", "materials", "logistics", "production"],
  Tank: ["firepower", "armor", "mobility", "reliability", "fuel", "materials", "logistics", "production"],
  CombatShip: ["firepower", "armor", "mobility", "reliability", "fuel", "materials", "logistics", "production"],
  TransportShip: ["capacity", "armor", "mobility", "reliability", "fuel", "materials", "logistics", "production"],
};
export const RESEARCH_BRANCH_NAMES: Record<ResearchBranch, string> = { firepower: "Firepower", reliability: "Reliability", materials: "Material efficiency", fuel: "Fuel efficiency", logistics: "Logistics", production: "Production", armor: "Protection", mobility: "Speed", handling: "Accuracy & handling", capacity: "Cargo capacity" };
export type ResearchPriority = "auto" | "paused" | "low" | "normal" | "high";
export interface ResearchPortfolio {
  levels: ResearchLevels; progress: ResearchLevels; focus: ResearchBranch | "auto";
  investment: "economy" | "balanced" | "ambitious";
  priority?: ResearchPriority;
  /** The national root is also its infantry program, preserving existing infantry research APIs. */
  programs?: Partial<Record<Exclude<EquipmentFamily, "Infantry">, ResearchPortfolio>>;
  primaryBranch: ResearchBranch;
  status: "researching" | "saving resources" | "capital isolated" | "complete" | "paused" | "government in exile";
  lastScience: number; totalScience: number; completedProjects: number;
  /** In-world year whose breakthrough draw was last made. */
  breakthroughYear?: number;
}
export interface ResearchState {
  byNationId: Map<NationId, ResearchPortfolio>; lastSlowTick: number; lastRetrofitSlowTick: number;
  weaponsSpent: number; steelSpent: number; retrofits: number; refitAnnouncedGenerationByNationId: Map<string, number>;
  licensesShared: number; lastLicenseSlowTick: number; licenseCooldowns: Map<string, number>;
  /** Highest national research total seen in the latest accounting cycle, used for technology diffusion. */
  leaderLevelTotal?: number;
}
export interface WeaponDesign {
  family?: EquipmentFamily;
  manufacturerId: NationId; levels: ResearchLevels; generation: number;
  firepower: number; reliability: number; weaponCost: number; steelCost: number; fuelUse: number; recovery: number;
  armor?: number; mobility?: number; capacity?: number; handling?: number;
}
export function emptyResearchLevels(): ResearchLevels {
  return { firepower: 0, reliability: 0, materials: 0, fuel: 0, logistics: 0, production: 0, armor: 0, mobility: 0, handling: 0, capacity: 0 };
}
function newProgram(): ResearchPortfolio {
  return { levels: emptyResearchLevels(), progress: emptyResearchLevels(), focus: "auto", investment: "balanced", priority: "auto",
    primaryBranch: "firepower", status: "paused", lastScience: 0, totalScience: 0, completedProjects: 0 };
}
export function getResearchState(world: WorldState): ResearchState {
  return world.research ??= { byNationId: new Map(), lastSlowTick: -1, lastRetrofitSlowTick: -10, weaponsSpent: 0,
    steelSpent: 0, retrofits: 0, refitAnnouncedGenerationByNationId: new Map(), licensesShared: 0, lastLicenseSlowTick: -60, licenseCooldowns: new Map() };
}
export function getResearchPortfolio(world: WorldState, nationId: NationId, family: EquipmentFamily = "Infantry"): ResearchPortfolio {
  const state = getResearchState(world);
  let root = state.byNationId.get(nationId);
  if (!root) { root = { ...newProgram(), programs: {} }; state.byNationId.set(nationId, root); }
  // Existing unified research becomes the starting point for each applicable equipment program once.
  if (!root.programs) {
    root.programs = {};
    for (const type of EQUIPMENT_FAMILIES) if (type !== "Infantry") {
      const program = newProgram();
      for (const branch of FAMILY_RESEARCH_BRANCHES[type]) { program.levels[branch] = root.levels[branch] ?? 0; program.progress[branch] = root.progress[branch] ?? 0; }
      root.programs[type] = program;
    }
  }
  const program = family === "Infantry" ? root : root.programs[family] ??= newProgram();
  for (const branch of RESEARCH_BRANCHES) {
    program.levels[branch] ??= 0; program.progress[branch] ??= 0;
    if (!FAMILY_RESEARCH_BRANCHES[family].includes(branch)) { program.levels[branch] = 0; program.progress[branch] = 0; }
  }
  if (program.focus !== "auto" && !FAMILY_RESEARCH_BRANCHES[family].includes(program.focus)) program.focus = "auto";
  if (!FAMILY_RESEARCH_BRANCHES[family].includes(program.primaryBranch)) program.primaryBranch = FAMILY_RESEARCH_BRANCHES[family][0]!;
  return program;
}
/** Science needed for a branch's first level. */
export const RESEARCH_BASE_COST = 45;
/** Extra science each existing branch level adds to the next level's cost. */
export const RESEARCH_LEVEL_COST = 35;
export function getResearchCost(portfolio: ResearchPortfolio, branch: ResearchBranch): number {
  const level = portfolio.levels[branch];
  return RESEARCH_BASE_COST + RESEARCH_LEVEL_COST * level + lateResearchCost(level) +
    3 * RESEARCH_BRANCHES.reduce((sum, key) => sum + (portfolio.levels[key] ?? 0), 0);
}
function validResearchLevel(level: number): number {
  return Number.isSafeInteger(level) && level > 0 ? level : 0;
}

export function cargoCapacityMultiplier(level: number): number {
  const effect = effectiveResearchLevel(validResearchLevel(level));
  return 1 + effect * 0.1 + 0.6 * -Math.expm1(-effect / 2);
}

export function designFromResearch(manufacturerId: NationId, levels: ResearchLevels, family: EquipmentFamily = "Infantry"): WeaponDesign {
  const designLevels = emptyResearchLevels(), effect = emptyResearchLevels();
  let generation = 0;
  for (const branch of FAMILY_RESEARCH_BRANCHES[family]) {
    const level = validResearchLevel(levels[branch]);
    designLevels[branch] = level;
    effect[branch] = effectiveResearchLevel(level);
    generation += level;
  }
  const armor = effect.armor, speed = effect.mobility, cargo = effect.capacity;
  return { manufacturerId, family, levels: designLevels, generation,
    firepower: 1 + effect.firepower * 0.06, handling: 1 + effect.handling * 0.025,
    armor: 1 + armor * 0.055,
    mobility: limitEquipmentStat(1 + speed * 0.045 - armor * 0.012 - cargo * 0.008, 0.75, 1.50, 0.05),
    capacity: cargoCapacityMultiplier(designLevels.capacity),
    reliability: limitEquipmentStat(1 + effect.reliability * 0.025 - effect.firepower * 0.015 - speed * 0.008 - cargo * 0.004, 0.72, 1.28, 0.03),
    weaponCost: limitEquipmentStat(1 + effect.firepower * 0.06 + effect.reliability * 0.02 + armor * 0.04 + speed * 0.025 + cargo * 0.04 + effect.handling * 0.02 - effect.materials * 0.045 - effect.production * 0.025, 0.50, 2.85, 0.05),
    steelCost: limitEquipmentStat(1 + effect.firepower * 0.08 + armor * 0.06 + cargo * 0.04 - effect.materials * 0.045 - effect.production * 0.02, 0.50, 2.85, 0.05),
    fuelUse: limitEquipmentStat(1 + effect.firepower * 0.04 + armor * 0.035 + speed * 0.04 + cargo * 0.025 - effect.fuel * 0.045 - effect.logistics * 0.015, 0.45, 2.05, 0.05),
    recovery: 1 + effect.logistics * 0.03 + effect.handling * 0.01 };
}
export function getNationalDesign(world: WorldState, nationId: NationId, family: EquipmentFamily = "Infantry"): WeaponDesign {
  if (!world.research?.byNationId.has(nationId)) return designFromResearch(nationId, emptyResearchLevels(), family);
  return designFromResearch(nationId, getResearchPortfolio(world, nationId, family).levels, family);
}
/** Branches each national doctrine favors in its research. */
export const DOCTRINE_PREFERRED_BRANCHES: Record<NationalDoctrine, readonly ResearchBranch[]> = {
  expansionist: ["firepower", "mobility", "handling"], merchant: ["materials", "production", "capacity"],
  technocrat: ["firepower", "reliability", "logistics"], guardian: ["armor", "reliability", "handling"],
  pragmatist: ["materials", "fuel", "production"], isolationist: ["reliability", "armor", "materials"],
};
/** Extra research progress a nation earns in a branch its doctrine favors. */
export const DOCTRINE_AFFINITY_BONUS = 0.25;

/**
 * Tells whether a nation's doctrine favors a research branch.
 *
 * @param world World to read.
 * @param nationId Nation to inspect.
 * @param branch Research branch.
 * @returns True when the branch is one of the doctrine's favored branches.
 */
export function hasDoctrineAffinity(world: WorldState, nationId: NationId, branch: ResearchBranch): boolean {
  return DOCTRINE_PREFERRED_BRANCHES[getNationCharacter(world, nationId).doctrine].includes(branch);
}

export function getResearchPriorities(world: WorldState, nationId: NationId, family: EquipmentFamily = "Infantry"): ResearchLevels {
  const character = getNationCharacter(world, nationId), weights = emptyResearchLevels();
  for (const branch of FAMILY_RESEARCH_BRANCHES[family]) weights[branch] = 1;
  for (const branch of DOCTRINE_PREFERRED_BRANCHES[character.doctrine]) if (weights[branch]) weights[branch] += 1.5;
  const nation = world.nations.find((item) => item.id === nationId);
  if (nation && nation.resources.steel < 30) weights.materials += 2;
  if (nation && nation.resourceFlow.delta.fuel < 0 && weights.fuel) weights.fuel += 3;
  if (world.wars.some((war) => war.nationAId === nationId || war.nationBId === nationId)) {
    if (weights.firepower) weights.firepower += 1.5; weights.reliability += 1;
  }
  const portfolio = getResearchPortfolio(world, nationId, family);
  if (portfolio.focus !== "auto" && weights[portfolio.focus]) weights[portfolio.focus] += 8;
  for (const branch of FAMILY_RESEARCH_BRANCHES[family]) {
    // Discount already-mature branches while preserving doctrine and focus.
    weights[branch] *= 10 / Math.max(10, portfolio.levels[branch]);
  }
  return weights;
}
export function getEquipmentResearchPriorities(
  world: WorldState, nationId: NationId, wars: WarAdjacency = buildWarAdjacency(world.wars),
): Record<EquipmentFamily, number> {
  const character = getNationCharacter(world, nationId), coastal = (getPortTargetsByNation(world).get(nationId)?.length ?? 0) > 0;
  const weights = { Infantry: 3, Tank: 1.5, CombatShip: coastal ? 1 : 0, TransportShip: coastal ? 0.8 : 0 };
  if (character.doctrine === "expansionist") weights.Tank += 1;
  if (character.doctrine === "guardian") weights.Infantry += 1;
  if (coastal && character.doctrine === "merchant") weights.TransportShip += 1.5;
  const enemies = wars.get(nationId);
  if (enemies?.size) {
    const observations = world.strategicThreatObservation.observationByNationId;
    const opposingShips = [...enemies].reduce((sum, id) =>
      sum + (observations.get(id)?.power.combatShips ?? 0), 0);
    const ownShips = observations.get(nationId)?.power.combatShips ?? 0;
    if (coastal && opposingShips > ownShips) {
      weights.CombatShip += Math.min(3, (opposingShips - ownShips) * 0.75);
    }
  }
  for (const family of EQUIPMENT_FAMILIES) {
    const program = getResearchPortfolio(world, nationId, family), priority = program.priority ?? "auto";
    if (priority !== "auto") weights[family] = { paused: 0, low: 0.35, normal: 1, high: 4 }[priority];
  }
  return weights;
}
export function getNationalResearchSummary(world: WorldState, nationId: NationId) {
  const programs = EQUIPMENT_FAMILIES.map((family) => getResearchPortfolio(world, nationId, family));
  return { lastScience: programs.reduce((sum, program) => sum + program.lastScience, 0), totalScience: programs.reduce((sum, program) => sum + program.totalScience, 0),
    completedProjects: programs.reduce((sum, program) => sum + program.completedProjects, 0) };
}
/** Lowest branch level that counts as a national research specialty. */
export const SPECIALTY_MIN_LEVEL = 3;

/**
 * Finds the research branch a nation has pushed furthest across all its equipment programs.
 *
 * @param world World to read.
 * @param nationId Nation to inspect.
 * @returns The strongest branch with its level and family, or null while no branch reaches SPECIALTY_MIN_LEVEL.
 */
export function getResearchSpecialty(world: WorldState, nationId: NationId): { branch: ResearchBranch; family: EquipmentFamily; level: number } | null {
  if (!world.research?.byNationId.has(nationId)) return null;
  let best: { branch: ResearchBranch; family: EquipmentFamily; level: number } | null = null;
  for (const family of EQUIPMENT_FAMILIES) {
    const program = getResearchPortfolio(world, nationId, family);
    for (const branch of FAMILY_RESEARCH_BRANCHES[family]) {
      const level = program.levels[branch];
      if (level >= SPECIALTY_MIN_LEVEL && level > (best?.level ?? 0)) best = { branch, family, level };
    }
  }
  return best;
}

/** Science a nation's scholars produce per cycle before any city or innovation bonus. */
export const BASIC_SCIENCE_BASE = 0.1;
/** Extra basic science per city. */
export const BASIC_SCIENCE_PER_CITY = 0.05;

/**
 * Computes the material-free science a nation's scholars produce each accounting cycle.
 *
 * @param world World to read.
 * @param nationId Nation to inspect.
 * @param cityCount Number of cities the nation holds.
 * @returns Science added to the nation's leading program.
 */
export function getBasicScience(world: WorldState, nationId: NationId, cityCount: number): number {
  return (BASIC_SCIENCE_BASE + BASIC_SCIENCE_PER_CITY * cityCount) * (0.5 + getNationCharacter(world, nationId).innovation);
}

interface ResearchAllocation {
  family: EquipmentFamily;
  program: ResearchPortfolio;
  priorities: ResearchLevels;
  materials: ReturnType<typeof getPrototypeMaterialRates>;
  science: number;
}

function allocateResearch(nation: NationRuntime, allocation: ResearchAllocation, budget: number): number {
  const science = prototypeScienceLimit(nation.resources, allocation.materials, budget);
  if (science <= 0) return 0;
  for (const [resource, rate] of allocation.materials) changeResource(nation, resource, -science * rate);
  allocation.science += science;
  return science;
}

/** Extra science output per research level a nation trails the world leader by. */
export const DIFFUSION_BONUS_PER_LEVEL = 0.02;
/** Largest science bonus technology diffusion can give. */
export const DIFFUSION_BONUS_LIMIT = 0.3;

/**
 * Computes the free science bonus a lagging nation gets from knowledge spreading from the leader.
 *
 * @param world World to read.
 * @param nationId Nation receiving the bonus.
 * @returns A multiplier increment from 0 to DIFFUSION_BONUS_LIMIT.
 */
export function getDiffusionBonus(world: WorldState, nationId: NationId): number {
  const leader = world.research?.leaderLevelTotal ?? 0;
  const levels = world.research?.byNationId.get(nationId)?.levels;
  if (!levels) return 0;
  const own = Object.values(levels).reduce((sum, level) => sum + level, 0);
  return Math.min(DIFFUSION_BONUS_LIMIT, Math.max(0, leader - own) * DIFFUSION_BONUS_PER_LEVEL);
}

/** Science output bonus per research pact partner. */
export const RESEARCH_PACT_BONUS = 0.2;
/** Number of research pact partners that still add to the bonus. */
export const RESEARCH_PACT_PARTNER_LIMIT = 3;

function advanceResearch(world: WorldState, nationId: NationId, { family, program, priorities, science }: ResearchAllocation): void {
  if (science <= 0) {
    program.status = "saving resources";
    return;
  }
  const sum = Object.values(priorities).reduce((value, item) => value + item, 0);
  const branches = FAMILY_RESEARCH_BRANCHES[family];
  program.primaryBranch = [...branches].sort((a, b) => priorities[b] - priorities[a])[0]!;
  // Each research pact adds a fifth to the nation's output, up to three partners.
  science *= 1 + RESEARCH_PACT_BONUS * Math.min(RESEARCH_PACT_PARTNER_LIMIT, countResearchPartners(world, nationId)) + getDiffusionBonus(world, nationId);
  program.lastScience = science;
  program.totalScience += science;
  program.status = "researching";
  for (const branch of branches) {
    if (!priorities[branch]) continue;
    program.progress[branch] += science * priorities[branch] / sum * (hasDoctrineAffinity(world, nationId, branch) ? 1 + DOCTRINE_AFFINITY_BONUS : 1);
    completeBranchLevel(world, nationId, family, program, branch);
  }
}

/** Raises a branch one level when its progress covers the cost, announcing the project. */
function completeBranchLevel(world: WorldState, nationId: NationId, family: EquipmentFamily, program: ResearchPortfolio, branch: ResearchBranch): void {
  const cost = getResearchCost(program, branch);
  if (program.progress[branch] + 1e-9 < cost || !Number.isSafeInteger(program.levels[branch] + 1)) return;
  program.progress[branch] = Math.max(0, program.progress[branch] - cost);
  program.levels[branch]++;
  program.completedProjects++;
  recordSimulationEvent(world, { category: "research", nationIds: [nationId], message: `${nationId} completed ${EQUIPMENT_FAMILY_NAMES[family]} / ${RESEARCH_BRANCH_NAMES[branch]} level ${program.levels[branch]}.` });
}

/** Adds material-free scholar progress to the program's primary branch. */
function addBasicProgress(world: WorldState, nationId: NationId, family: EquipmentFamily, program: ResearchPortfolio, priorities: ResearchLevels, amount: number): void {
  const branch = [...FAMILY_RESEARCH_BRANCHES[family]].sort((a, b) => priorities[b] - priorities[a])[0]!;
  program.progress[branch] += amount;
  completeBranchLevel(world, nationId, family, program, branch);
}

/**
 * Gives the nation's main infantry branch a full level of progress in a breakthrough year.
 *
 * @param world World to read and announce in.
 * @param nationId Nation whose scientists may break through.
 * @param root The nation's root research program.
 */
function applyBreakthrough(world: WorldState, nationId: NationId, root: ResearchPortfolio): void {
  const year = getWeatherYear(world);
  if (root.breakthroughYear === year) return;
  root.breakthroughYear = year;
  if (!hasBreakthrough(world, nationId, year)) return;
  root.progress[root.primaryBranch] += getResearchCost(root, root.primaryBranch);
  recordSimulationEvent(world, { category: "research", nationIds: [nationId],
    message: `Breakthrough in ${nationId}: scientists leap ahead in ${RESEARCH_BRANCH_NAMES[root.primaryBranch].toLowerCase()}.` });
}

export function updateResearch(world: WorldState): void {
  if (!world.settings?.researchEnabled) return;
  // The science budget and material costs apply once per ten-day accounting cycle.
  const state = getResearchState(world);
  if (state.lastSlowTick === world.time.slowTick) return;
  state.lastSlowTick = world.time.slowTick;
  const retained = new Set(world.nations.filter((nation) => nation.integratedIntoId || isNationPresent(world, nation)).map((nation) => nation.id));
  for (const id of state.byNationId.keys()) if (!retained.has(id)) {
    state.byNationId.delete(id);
    for (const key of state.refitAnnouncedGenerationByNationId.keys()) if (key === id || key.startsWith(`${id}|`)) state.refitAnnouncedGenerationByNationId.delete(key);
  }
  let leaderTotal = 0;
  for (const portfolio of state.byNationId.values()) leaderTotal = Math.max(leaderTotal, Object.values(portfolio.levels).reduce((sum, level) => sum + level, 0));
  state.leaderLevelTotal = leaderTotal;
  const cities = getCityTargetsByNation(world);
  const wars = buildWarAdjacency(world.wars);
  const manualGovernment = getManualGovernmentId(world);
  for (const nation of world.nations) {
    if (nation.integratedIntoId || !retained.has(nation.id)) continue;
    const programs = EQUIPMENT_FAMILIES.map((family) => getResearchPortfolio(world, nation.id, family));
    for (const program of programs) program.lastScience = 0;
    if (!isNationActive(nation)) { for (const program of programs) program.status = "government in exile"; continue; }
    if (!isNationRegionSupplied(world, nation.id, nation.capitalMesoId)) { for (const program of programs) program.status = "capital isolated"; continue; }
    const weights = getEquipmentResearchPriorities(world, nation.id, wars), total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    for (const family of EQUIPMENT_FAMILIES) if (!weights[family]) {
      const program = getResearchPortfolio(world, nation.id, family);
      program.status = "paused";
    }
    if (!total) continue;
    const root = getResearchPortfolio(world, nation.id);
    applyBreakthrough(world, nation.id, root);
    const investment = root.investment === "ambitious" ? 1.5 : root.investment === "economy" ? 0.5 : 1;
    const capacity = Math.min(3.5, 0.9 + (cities.get(nation.id)?.length ?? 0) * 0.16 + getNationCharacter(world, nation.id).innovation * 0.5) * investment;
    const materialLimit = Math.min(Math.max(0, nation.resources.steel - 6) / 0.4, Math.max(0, nation.resources.weapons - 6) / 0.2);
    const baseBudget = Math.min(capacity, materialLimit);
    const bonus = nation.treasury?.researchFunding && baseBudget >= 0.1
      ? Math.min(capacity * 0.6, materialLimit - baseBudget, nation.treasury.balance / 2) : 0;
    const budget = baseBudget + bonus;
    const industry = nation.resourceFlow.lastTick === world.time.slowTick ? nation.resourceFlow.industry : undefined;
    const desiredBudget = capacity + (nation.treasury?.researchFunding ? Math.min(capacity * 0.6, nation.treasury.balance / 2) : 0);
    const demand: Partial<NationResources> | undefined = industry ? { steel: desiredBudget * 0.4, weapons: desiredBudget * 0.2 } : undefined;
    if (industry) industry.researchDemand = demand;
    let usedBudget = 0;
    const observeFuel = world.instrumentation?.observeFuelFlow;
    const fuelBeforeResearch = observeFuel ? nation.resources.fuel : 0;
    let requestedFuel = 0;
    const allocations: ResearchAllocation[] = [];
    for (const family of EQUIPMENT_FAMILIES) {
      if (!weights[family]) continue;
      const program = getResearchPortfolio(world, nation.id, family);
      const materials = getPrototypeMaterialRates(nation.resources, family);
      const allocation = { family, program, materials, priorities: getResearchPriorities(world, nation.id, family), science: 0 };
      allocations.push(allocation);
      const desiredShare = desiredBudget * weights[family] / total;
      if (demand || observeFuel) {
        for (const [resource, rate] of materials) {
          if (demand) demand[resource] = (demand[resource] ?? 0) + desiredShare * rate;
          if (observeFuel && resource === "fuel") requestedFuel += desiredShare * rate;
        }
      }
      if (budget >= 0.1) usedBudget += allocateResearch(nation, allocation, budget * weights[family] / total);
    }
    // Preserve each program's first share. Allocate unused capacity only to enabled programs that can pay their costs.
    if (world.settings.economicPlanningEnabled !== false && nation.id !== manualGovernment &&
      budget >= 0.1 && budget - usedBudget > 1e-9 && allocations.length > 1) {
      const firstPass = usedBudget;
      for (const allocation of [...allocations].sort((a, b) => weights[b.family] - weights[a.family])) {
        if (budget - usedBudget <= 1e-9) break;
        const fuelBeforeExtra = observeFuel ? nation.resources.fuel : 0;
        usedBudget += allocateResearch(nation, allocation, budget - usedBudget);
        if (observeFuel) requestedFuel += fuelBeforeExtra - nation.resources.fuel;
      }
      if (usedBudget > firstPass) world.instrumentation?.incrementCounter("research.reallocatedScience", usedBudget - firstPass);
    }
    // Scholars make some progress even when the nation cannot afford prototype materials.
    const lead = [...allocations].sort((a, b) => weights[b.family] - weights[a.family])[0];
    for (const allocation of allocations) advanceResearch(world, nation.id, allocation);
    if (lead) addBasicProgress(world, nation.id, lead.family, lead.program, lead.priorities, getBasicScience(world, nation.id, cities.get(nation.id)?.length ?? 0));
    if (observeFuel && requestedFuel > 0) {
      world.instrumentation?.observeFuelFlow?.({ category: "research", nationId: nation.id,
        stock: fuelBeforeResearch, requested: requestedFuel, consumed: fuelBeforeResearch - nation.resources.fuel });
    }
    const steel = usedBudget * 0.4, weapons = usedBudget * 0.2;
    if (usedBudget > 0) {
      changeResource(nation, "steel", -steel);
      changeResource(nation, "weapons", -weapons);
      state.steelSpent += steel; state.weaponsSpent += weapons;
      if (nation.treasury && usedBudget > baseBudget) spendTreasury(nation.treasury, "research", (usedBudget - baseBudget) * 2);
    }
  }
}
