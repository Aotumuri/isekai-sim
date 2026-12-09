// Free companies form in wartime, sell their swords to the highest bidder, reinforce their employers' armies and turn coat when unpaid.
import type { NationId } from "../worldgen/nation";
import { COMMERCE_YEAR, PRICE_INTERVAL, drawUnit, getCommerceState, isCommerceActive, recordCommerceHeadline, type MercenaryCompany } from "./commerce-state";
import { getDomesticUnrest } from "./domestic-unrest";
import { getNationalMilitaryStrength } from "./diplomatic-crises";
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Contract length in slow ticks (three years). */
export const CONTRACT_DURATION = COMMERCE_YEAR * 3;

/** Manpower a company's land reinforcements cannot raise a unit above. */
export const MERCENARY_MANPOWER_CAP = 1200;

/** Manpower restored per strength point of the company, per quarter and unit. */
export const REINFORCEMENT_PER_STRENGTH = 25;

/** Units reinforced per company each quarter. */
export const REINFORCED_UNITS = 8;

/** Chance per year that a company in a war loses a point of strength. */
export const CASUALTY_CHANCE = 0.35;

/** Yearly chance that a new company forms while wars rage. */
export const FORMATION_CHANCE = 0.4;

const SYLLABLES = ["Kor", "Dan", "Vel", "Mor", "Ash", "Rek", "Tal", "Gor", "Ven", "Hask", "Brun", "Sar", "Dral", "Fen"];

function createCompanyName(world: WorldState, number: number): string {
  const h = identityHash(`${world.worldSeed ?? 0}:company:${number}`);
  return `${SYLLABLES[h % SYLLABLES.length]}${SYLLABLES[Math.floor(h / 16) % SYLLABLES.length]!.toLowerCase()}`;
}

/**
 * Returns the company a nation currently employs.
 *
 * @param world World to read.
 * @param nationId Employer to look up.
 * @returns The hired company, or undefined.
 */
export function getEmployedCompany(world: WorldState, nationId: NationId): MercenaryCompany | undefined {
  return world.commerce?.companies.find((company) => company.employerId === nationId);
}

function getEnemies(world: WorldState, nationId: NationId): NationId[] {
  return world.wars.flatMap((war) => war.nationAId === nationId ? [war.nationBId] : war.nationBId === nationId ? [war.nationAId] : []);
}

/**
 * Pays, thins out and possibly loses every company once a year, forms new ones in war and hires them out to needy nations.
 *
 * @param world World to update.
 */
export function updateMercenaries(world: WorldState): void {
  if (!isCommerceActive(world)) return;
  const state = getCommerceState(world);
  const activeIds = new Set(world.nations.filter(isNationActive).map(({ id }) => id));
  for (const company of [...state.companies]) {
    const employer = company.employerId ? world.nations.find((nation) => nation.id === company.employerId) : undefined;
    if (!employer || !activeIds.has(employer.id)) { delete company.employerId; continue; }
    const treasury = employer.treasury;
    const enemies = getEnemies(world, employer.id);
    if (treasury && treasury.balance >= company.wage) {
      treasury.balance -= company.wage;
      company.unpaidYears = 0;
      if (enemies.length) company.fame += 1;
    } else {
      company.unpaidYears += 1;
      if (company.unpaidYears >= 1) { betrayEmployer(world, company, employer.id, enemies, activeIds); continue; }
    }
    if (enemies.length && drawUnit(world, `casualty:${company.id}:${world.time.slowTick}`) < CASUALTY_CHANCE) company.strength -= 1;
    if (company.strength <= 0) {
      state.companies.splice(state.companies.indexOf(company), 1);
      recordCommerceHeadline(world, "mercenary-destroyed", [employer.id], [company.name], `The ${company.name} Company was destroyed fighting for ${employer.id}.`);
    } else if (world.time.slowTick >= company.contractEndsSlowTick) delete company.employerId;
  }
  turnIdleCompaniesToBanditry(world, activeIds);
  const cap = 2 + Math.floor(activeIds.size / 8);
  if (world.wars.length > 0 && state.companies.length < cap && drawUnit(world, `formcompany:${world.time.slowTick}`) < FORMATION_CHANCE) {
    const strength = 2 + Math.floor(drawUnit(world, `companystrength:${state.nextCompany}`) * 6);
    const company: MercenaryCompany = { id: `company-${state.nextCompany}`, name: createCompanyName(world, state.nextCompany++), strength, fame: 0,
      contractEndsSlowTick: 0, wage: 6 + strength * 3, unpaidYears: 0, foundedSlowTick: world.time.slowTick };
    state.companies.push(company);
    recordCommerceHeadline(world, "mercenary-founded", [], [company.name], `A free company, the ${company.name} Company, formed from disbanded soldiers.`);
  }
  hireCompanies(world);
}

/** Years without work after which a free company may turn to banditry, and the chance each year after. */
export const BANDIT_IDLE_YEARS = 3;
export const BANDIT_CHANCE = 0.4;

/** Unrest a bandit raid adds, and the share of the treasury it carries off. */
export const BANDIT_UNREST = 8;
export const BANDIT_LOOT_SHARE = 0.08;

function turnIdleCompaniesToBanditry(world: WorldState, activeIds: Set<NationId>): void {
  const state = getCommerceState(world);
  const victims = world.nations.filter((nation) => activeIds.has(nation.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const company of [...state.companies]) {
    if (company.employerId) { company.idleYears = 0; continue; }
    company.idleYears = (company.idleYears ?? 0) + 1;
    if (company.idleYears < BANDIT_IDLE_YEARS || !victims.length || drawUnit(world, `bandits:${company.id}:${world.time.slowTick}`) >= BANDIT_CHANCE) continue;
    const victim = victims[Math.floor(drawUnit(world, `banditvictim:${company.id}:${world.time.slowTick}`) * victims.length)]!;
    state.companies.splice(state.companies.indexOf(company), 1);
    if (victim.treasury) victim.treasury.balance *= 1 - BANDIT_LOOT_SHARE;
    if (hasPoliticalTurbulence(world)) { const unrest = getDomesticUnrest(world, victim.id); unrest.pressure = Math.min(100, unrest.pressure + BANDIT_UNREST); }
    recordCommerceHeadline(world, "mercenary-bandits", [victim.id], [company.name], `The idle ${company.name} Company turned bandit and plundered the lands of ${victim.id}.`);
  }
}

function betrayEmployer(world: WorldState, company: MercenaryCompany, employerId: NationId, enemies: NationId[], activeIds: Set<NationId>): void {
  const buyer = enemies.map((id) => world.nations.find((nation) => nation.id === id)).find((nation) => nation && activeIds.has(nation.id) && (nation.treasury?.balance ?? 0) >= company.wage * 2);
  if (buyer) {
    company.employerId = buyer.id;
    company.contractEndsSlowTick = world.time.slowTick + CONTRACT_DURATION;
    company.unpaidYears = 0;
    recordCommerceHeadline(world, "mercenary-defected", [buyer.id, employerId], [company.name], `The ${company.name} Company, unpaid by ${employerId}, switched sides to ${buyer.id}.`);
  } else {
    delete company.employerId;
    const employer = world.nations.find((nation) => nation.id === employerId);
    if (employer?.treasury) employer.treasury.balance *= 0.85;
    if (hasPoliticalTurbulence(world)) { const unrest = getDomesticUnrest(world, employerId); unrest.pressure = Math.min(100, unrest.pressure + 6); }
    recordCommerceHeadline(world, "mercenary-plunder", [employerId], [company.name], `The unpaid ${company.name} Company plundered the lands of ${employerId} and left.`);
  }
}

function hireCompanies(world: WorldState): void {
  const state = getCommerceState(world);
  const free = state.companies.filter((company) => !company.employerId).sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1));
  if (!free.length) return;
  const needy = world.nations.filter((nation) => isNationActive(nation) && nation.treasury && !getEmployedCompany(world, nation.id)).map((nation) => {
    const enemies = getEnemies(world, nation.id);
    const foe = enemies.reduce((sum, id) => sum + getNationalMilitaryStrength(world, id), 0);
    return { nation, enemies, deficit: foe - getNationalMilitaryStrength(world, nation.id) };
  }).filter(({ enemies, deficit }) => enemies.length > 0 && deficit > 0).sort((a, b) => b.deficit - a.deficit || (a.nation.id < b.nation.id ? -1 : 1));
  for (const company of free) {
    const index = needy.findIndex(({ nation }) => (nation.treasury?.balance ?? 0) >= company.wage * 2 + 40);
    if (index < 0) break;
    const { nation, enemies } = needy.splice(index, 1)[0]!;
    company.employerId = nation.id;
    company.contractEndsSlowTick = world.time.slowTick + CONTRACT_DURATION;
    company.unpaidYears = 0;
    recordCommerceHeadline(world, "mercenary-hired", [nation.id, enemies[0]!], [company.name], `${nation.id} hired the ${company.name} Company against ${enemies[0]}.`);
  }
}

/**
 * Tops up the weakest land units of every employer once a quarter, as the hired company fills their ranks.
 *
 * @param world World to update.
 */
export function reinforceWithMercenaries(world: WorldState): void {
  const state = world.commerce;
  if (!state?.companies.length || world.time.slowTick % PRICE_INTERVAL !== 0) return;
  for (const company of state.companies) {
    if (!company.employerId) continue;
    const units = world.units.filter((unit) => unit.nationId === company.employerId && unit.domain === "land" && unit.manpower > 0 && unit.manpower < MERCENARY_MANPOWER_CAP)
      .sort((a, b) => a.manpower - b.manpower || (a.id < b.id ? -1 : 1)).slice(0, REINFORCED_UNITS);
    for (const unit of units) unit.manpower = Math.min(MERCENARY_MANPOWER_CAP, unit.manpower + company.strength * REINFORCEMENT_PER_STRENGTH);
  }
}
