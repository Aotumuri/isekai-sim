// Lets faiths spread district by district, be founded by prophets, split in schisms, hold holy cities and drive holy wars.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getDomesticUnrest } from "./domestic-unrest";
import { addGreatPerson } from "./great-people";
import { startDiplomaticWar } from "./diplomatic-crises";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { dominantGroup, getRegionalPopulations, populationColor, POPULATION_GROUPS } from "./regional-population";
import { drawRulerName } from "./rulers";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** How a religion came into being. */
export type ReligionKind = "ancient" | "prophecy" | "schism";

/** One religion of the world, from the six ancient faiths to prophecies and schisms founded later. */
export interface Religion {
  id: string;
  name: string;
  /** Index of the population faith group whose followers it draws from. */
  family: number;
  /** Religion this one broke away from, for schisms. */
  parentId?: string;
  founder: string;
  /** In-world year of founding; negative for the ancient faiths. */
  foundedYear: number;
  kind: ReligionKind;
  holyCity?: MesoRegionId;
  /** Missionary drive from 0 to 100. */
  zeal: number;
  /** In-world year the last district was lost, once it has died out. */
  extinctYear?: number;
}

/** Mutable religious state of the world. */
export interface ReligionState {
  byId: Map<string, Religion>;
  /** Majority religion of every land district. */
  district: Map<MesoRegionId, string>;
  /** Owner of each holy city at the last review, to notice its fall. */
  holyOwner: Map<string, NationId | undefined>;
  nextNumber: number;
  /** Holy wars still being fought. */
  holyWars: { aggressor: NationId; defender: NationId; faithId: string; enemyFaithId: string }[];
  lastYear: number;
  /** In-world year of the latest prophecy and schism, to keep them rare events. */
  lastFoundingYear: number;
  /** Bumped whenever a district changes religion, so views can redraw. */
  version: number;
}

/** Most living religions the world can hold, so the map palette stays readable. */
export const MAX_LIVING_RELIGIONS = 14;

/** Yearly chance (per thousand) that a prophet founds a new religion somewhere. */
export const PROPHECY_PER_THOUSAND = 80;

/** Yearly chance (per thousand) that a large religion splits in a schism. */
export const SCHISM_PER_THOUSAND = 60;

/** Years that must pass after any new religion before another prophecy or schism. */
export const FOUNDING_COOLDOWN_YEARS = 12;

/** Districts a religion needs before it can split. */
export const SCHISM_MIN_DISTRICTS = 6;

/** Zeal a nation's state religion needs before the nation may proclaim a holy war. */
export const HOLY_WAR_MIN_ZEAL = 55;

/** Share of the old faith's followers that move to the new faith when a district converts to another family. */
export const CONVERSION_SHARE = 0.6;

const ROOTS = ["Alva", "Bresh", "Corin", "Dael", "Eshar", "Fenn", "Gorith", "Hael", "Ilun", "Jarum", "Kesh", "Lorn", "Mira", "Nael", "Orun", "Pell", "Quor", "Rhun", "Sael", "Tavin", "Ulm", "Vael", "Wyrn", "Yesh", "Zora"];
const FORMS = ["Way of", "Church of", "Covenant of", "Circle of", "Faith of", "Order of"];
const SCHISM_PREFIXES = ["Reformed", "Orthodox", "Reborn", "Pure", "Eastern", "Northern", "Restored", "Old", "True"];

/**
 * Returns the religious state, building it from the district faith populations on first use.
 *
 * @param world World to read.
 * @returns The religious state; the six ancient faiths start with their holy cities in place.
 */
export function getReligionState(world: WorldState): ReligionState {
  if (world.religions) return world.religions;
  const state: ReligionState = { byId: new Map(), district: new Map(), holyOwner: new Map(), nextNumber: 0, holyWars: [], lastYear: -1, lastFoundingYear: -Infinity, version: 0 };
  const populations = getRegionalPopulations(world);
  const seed = world.worldSeed ?? 0;
  const owners = getOwnerByMesoId(world);
  const mesoById = new Map(world.mesoRegions.map((region) => [region.id, region]));
  POPULATION_GROUPS.faith.forEach((name, family) => {
    const draw = identityHash(`${seed}:ancient-faith:${family}`);
    state.byId.set(`faith-${family}`, { id: `faith-${family}`, name, family, kind: "ancient", founder: drawRulerName(world, "prophet", family),
      foundedYear: -(150 + draw % 700), zeal: 35 + (draw >>> 8) % 40 });
  });
  const best = new Map<number, { id: MesoRegionId; score: number }>();
  for (const [id, population] of populations) {
    const family = dominantGroup(population.faith);
    state.district.set(id, `faith-${family}`);
    const meso = mesoById.get(id);
    const score = population.faith[family]! * (meso?.building === "capital" ? 3 : meso?.building === "city" ? 2 : 1) + identityHash(`${seed}:${id}`) % 100 / 1000;
    if (score > (best.get(family)?.score ?? -1)) best.set(family, { id, score });
  }
  for (const [family, { id }] of best) {
    const religion = state.byId.get(`faith-${family}`)!;
    religion.holyCity = id;
    state.holyOwner.set(religion.id, owners.get(id));
  }
  return world.religions = state;
}

/**
 * Looks up the religion followed by most people of a district.
 *
 * @param world World to read.
 * @param id District to look up.
 * @returns The district's religion, or undefined for sea and unknown districts.
 */
export function getDistrictReligion(world: WorldState, id: MesoRegionId): Religion | undefined {
  const state = world.religions;
  const religionId = state?.district.get(id);
  return religionId ? state!.byId.get(religionId) : undefined;
}

/**
 * Counts the districts that follow each religion.
 *
 * @param state Religious state to read.
 * @returns District counts keyed by religion id; religions without districts are absent.
 */
export function countReligionDistricts(state: ReligionState): Map<string, number> {
  const counts = new Map<string, number>();
  for (const religionId of state.district.values()) counts.set(religionId, (counts.get(religionId) ?? 0) + 1);
  return counts;
}

/**
 * Finds the state religion of a nation: the religion of its capital district, or else its most common one.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns The religion, or undefined when the nation owns no land.
 */
export function getStateReligion(world: WorldState, nationId: NationId): Religion | undefined {
  const state = getReligionState(world);
  const nation = world.nations.find((candidate) => candidate.id === nationId);
  const capital = nation ? state.district.get(nation.capitalMesoId) : undefined;
  if (capital && getOwnerByMesoId(world).get(nation!.capitalMesoId) === nationId) return state.byId.get(capital);
  const counts = new Map<string, number>();
  for (const [id, owner] of getOwnerByMesoId(world)) {
    const religionId = owner === nationId ? state.district.get(id) : undefined;
    if (religionId) counts.set(religionId, (counts.get(religionId) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return top ? state.byId.get(top[0]) : undefined;
}

/**
 * Picks the display color of a religion; offshoots shift the hue of the faith they draw from.
 *
 * @param state Religious state.
 * @param religion Religion to color.
 * @returns A 24-bit RGB color.
 */
export function getReligionColor(state: ReligionState, religion: Religion): number {
  const base = populationColor(religion.family);
  if (religion.kind === "ancient") return base;
  const shift = (identityHash(religion.id) % 5) + 1;
  return rotateHue(base, religion.kind === "schism" ? 22 * shift : -34 * shift, religion.kind === "schism" ? 0.82 : 1.12);
}

function rotateHue(color: number, degrees: number, lightness: number): number {
  const r = (color >> 16 & 255) / 255, g = (color >> 8 & 255) / 255, b = (color & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h * 60 + degrees) % 360 + 360) % 360;
  const l = Math.min(0.78, Math.max(0.3, (max + min) / 2 * lightness)), s = Math.min(0.85, d === 0 ? 0 : d / (1 - Math.abs(max + min - 1)));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h / 60 % 2 - 1)), m = l - c / 2;
  const [rr, gg, bb] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return (Math.round((rr! + m) * 255) << 16) | (Math.round((gg! + m) * 255) << 8) | Math.round((bb! + m) * 255);
}

function landNeighbors(world: WorldState): Map<MesoRegionId, MesoRegionId[]> {
  const land = world.mesoRegions.filter(({ type }) => type !== "sea");
  const ids = new Set(land.map(({ id }) => id));
  return new Map(land.map((region) => [region.id, region.neighbors.map((n) => n.id).filter((n) => ids.has(n))] as const));
}

function nameNewReligion(world: WorldState, state: ReligionState, parent: Religion | undefined, number: number): string {
  const draw = identityHash(`${world.worldSeed ?? 0}:religion:${number}`);
  const taken = new Set([...state.byId.values()].map((religion) => religion.name));
  for (let attempt = 0; ; attempt++) {
    const name = parent ? `${SCHISM_PREFIXES[(draw + attempt) % SCHISM_PREFIXES.length]} ${parent.name.replace(/^(Reformed|Orthodox|Reborn|Pure|Eastern|Northern|Restored|Old|True) /, "")}`
      : `${FORMS[(draw >>> 4) % FORMS.length]} ${ROOTS[(draw + attempt) % ROOTS.length]}`;
    // Once every plain combination is used, later faiths carry a counting suffix.
    const unique = attempt < SCHISM_PREFIXES.length ? name : `${name} ${"I".repeat(Math.min(attempt - SCHISM_PREFIXES.length + 2, 30))}`;
    if (!taken.has(unique)) return unique;
  }
}

/**
 * Moves a district's population toward the faith family of a new religion and records the new majority.
 *
 * @param world World to update.
 * @param state Religious state.
 * @param id District that converts.
 * @param religion Religion the district now follows.
 */
function convertDistrict(world: WorldState, state: ReligionState, id: MesoRegionId, religion: Religion): void {
  const population = getRegionalPopulations(world).get(id);
  const previous = state.byId.get(state.district.get(id) ?? "");
  state.district.set(id, religion.id);
  state.version += 1;
  if (!population || !previous || previous.family === religion.family) return;
  const moved = population.faith[previous.family]! * CONVERSION_SHARE;
  population.faith[previous.family]! -= moved;
  population.faith[religion.family]! += moved;
  const top = dominantGroup(population.faith);
  if (top !== religion.family) {
    const gap = (population.faith[top]! - population.faith[religion.family]!) / 2 + 1e-6;
    population.faith[top]! -= gap;
    population.faith[religion.family]! += gap;
  }
  world.populationRevision = (world.populationRevision ?? 0) + 1;
}

/** Re-reads the district populations so that migration or assimilation that flipped a district's faith family changes its religion. */
function syncDistrictFamilies(world: WorldState, state: ReligionState, neighbors: Map<MesoRegionId, MesoRegionId[]>): void {
  for (const [id, population] of getRegionalPopulations(world)) {
    const current = state.byId.get(state.district.get(id) ?? "");
    const family = dominantGroup(population.faith);
    if (current && current.family === family) continue;
    const near = new Map<string, number>();
    for (const next of neighbors.get(id) ?? []) {
      const religion = state.byId.get(state.district.get(next) ?? "");
      if (religion?.family === family) near.set(religion.id, (near.get(religion.id) ?? 0) + 1);
    }
    const choice = [...near].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? `faith-${family}`;
    state.district.set(id, choice);
    state.version += 1;
  }
}

function spreadReligions(world: WorldState, state: ReligionState, year: number, neighbors: Map<MesoRegionId, MesoRegionId[]>): void {
  const owners = getOwnerByMesoId(world);
  const stateReligion = new Map<NationId, string | undefined>();
  const stateOf = (id: NationId | undefined) => {
    if (!id) return undefined;
    if (!stateReligion.has(id)) stateReligion.set(id, getStateReligion(world, id)?.id);
    return stateReligion.get(id);
  };
  const seed = world.worldSeed ?? 0;
  const changes: [MesoRegionId, Religion][] = [];
  for (const [id, around] of neighbors) {
    const current = state.district.get(id);
    if (!current || !around.length) continue;
    const counts = new Map<string, number>();
    for (const next of around) { const religionId = state.district.get(next); if (religionId && religionId !== current) counts.set(religionId, (counts.get(religionId) ?? 0) + 1); }
    const owner = owners.get(id), backed = stateOf(owner);
    if (backed && backed !== current) counts.set(backed, counts.get(backed) ?? 0);
    const resist = 0.35 + (state.byId.get(current)?.holyCity === id ? 0.45 : 0) + (backed === current ? 0.2 : 0);
    let winner: Religion | undefined, winnerChance = 0;
    for (const [religionId, count] of counts) {
      const religion = state.byId.get(religionId);
      if (!religion || religion.extinctYear !== undefined) continue;
      const pressure = count / around.length * (0.3 + religion.zeal / 100 * 0.7) + (backed === religionId ? 0.2 + 0.3 * religion.zeal / 100 : 0);
      const chance = Math.max(0, pressure - resist * 0.5) * 0.12;
      if (chance > winnerChance) { winner = religion; winnerChance = chance; }
    }
    if (winner && identityHash(`${seed}:spread:${year}:${id}`) % 10000 < winnerChance * 10000) changes.push([id, winner]);
  }
  for (const [id, religion] of changes) convertDistrict(world, state, id, religion);
}

function reviewZeal(world: WorldState, state: ReligionState, year: number): void {
  const counts = countReligionDistricts(state);
  for (const religion of state.byId.values()) {
    const count = counts.get(religion.id) ?? 0;
    if (!count) {
      if (religion.extinctYear === undefined) {
        religion.extinctYear = year;
        recordSimulationEvent(world, { category: "politics", nationIds: [],
          message: `Faith faded: ${religion.name} has lost its last district.` });
      }
      continue;
    }
    // Zeal wanes toward a calm baseline and flares when a religion is hemmed in.
    const drift = (45 - religion.zeal) * 0.04 + (count <= 3 ? 1.5 : 0) + (identityHash(`${world.worldSeed ?? 0}:zeal:${religion.id}:${year}`) % 5) - 2;
    religion.zeal = Math.max(10, Math.min(95, Math.round((religion.zeal + drift) * 10) / 10));
  }
}

function watchHolyCities(world: WorldState, state: ReligionState): void {
  const owners = getOwnerByMesoId(world);
  for (const religion of state.byId.values()) {
    if (!religion.holyCity || religion.extinctYear !== undefined) continue;
    const owner = owners.get(religion.holyCity), before = state.holyOwner.get(religion.id);
    state.holyOwner.set(religion.id, owner);
    if (!owner || !before || owner === before) continue;
    religion.zeal = Math.min(95, religion.zeal + 12);
    const ownerReligion = getStateReligion(world, owner);
    recordSimulationEvent(world, { category: "politics", nationIds: [owner, before],
      message: `Holy city taken by ${owner}: ${religion.name} loses its holy city to ${ownerReligion?.id === religion.id ? "a fellow believer" : "unbelievers"}.` });
  }
}

function foundProphecy(world: WorldState, state: ReligionState, year: number, neighbors: Map<MesoRegionId, MesoRegionId[]>): void {
  const seed = world.worldSeed ?? 0;
  const living = [...state.byId.values()].filter((religion) => religion.extinctYear === undefined);
  if (living.length >= MAX_LIVING_RELIGIONS || year - state.lastFoundingYear < FOUNDING_COOLDOWN_YEARS || identityHash(`${seed}:prophecy:${year}`) % 1000 >= PROPHECY_PER_THOUSAND) return;
  const owners = getOwnerByMesoId(world);
  // Prophets arise in the most troubled districts, since hardship breeds new hope.
  const candidates = [...neighbors.keys()].map((id) => {
    const owner = owners.get(id);
    const unrest = owner ? world.domesticUnrest?.byNationId.get(owner)?.pressure ?? 0 : 0;
    return { id, owner, score: unrest + identityHash(`${seed}:prophet-site:${year}:${id}`) % 60 };
  }).filter(({ owner }) => owner !== undefined).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const site = candidates[0];
  if (!site?.owner) return;
  const number = state.nextNumber++;
  const current = state.byId.get(state.district.get(site.id) ?? "");
  const religion: Religion = { id: `religion-${number}`, name: nameNewReligion(world, state, undefined, number), family: current?.family ?? 0,
    founder: drawRulerName(world, `${site.owner}:prophet`, number), foundedYear: year, kind: "prophecy", holyCity: site.id, zeal: 60 + identityHash(`${seed}:zeal0:${number}`) % 30 };
  state.lastFoundingYear = year;
  state.byId.set(religion.id, religion);
  state.holyOwner.set(religion.id, site.owner);
  addGreatPerson(world, { name: religion.founder, kind: "prophet", nationId: site.owner, birthYear: year, diesYear: year + 30, religionId: religion.id });
  state.district.set(site.id, religion.id);
  state.version += 1;
  for (const next of neighbors.get(site.id) ?? []) if (state.district.get(next) === current?.id && identityHash(`${seed}:prophet-flock:${number}:${next}`) % 100 < 45) state.district.set(next, religion.id);
  recordSimulationEvent(world, { category: "politics", nationIds: [site.owner],
    message: `Faith founded in ${site.owner}: the prophet ${religion.founder} preaches ${religion.name} in ${site.id.replace("meso-", "District ")}.` });
}

function splitSchism(world: WorldState, state: ReligionState, year: number): void {
  const seed = world.worldSeed ?? 0;
  const counts = countReligionDistricts(state);
  const living = [...state.byId.values()].filter((religion) => religion.extinctYear === undefined);
  if (living.length >= MAX_LIVING_RELIGIONS || year - state.lastFoundingYear < FOUNDING_COOLDOWN_YEARS) return;
  const owners = getOwnerByMesoId(world);
  const parent = living.filter((religion) => (counts.get(religion.id) ?? 0) >= SCHISM_MIN_DISTRICTS)
    .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.id.localeCompare(b.id))
    .find((religion) => identityHash(`${seed}:schism:${year}:${religion.id}`) % 1000 < SCHISM_PER_THOUSAND);
  if (!parent) return;
  // The nation with the most followers and the most unrest breaks with the old church.
  const byNation = new Map<NationId, MesoRegionId[]>();
  for (const [id, religionId] of state.district) {
    const owner = owners.get(id);
    if (owner && religionId === parent.id) byNation.set(owner, [...(byNation.get(owner) ?? []), id]);
  }
  // Followers, unrest and a dash of chance decide which nation breaks with the old church.
  const rebelScore = (owner: NationId, ids: MesoRegionId[]) => ids.length + (world.domesticUnrest?.byNationId.get(owner)?.pressure ?? 0) / 20 + identityHash(`${seed}:rebel:${year}:${owner}`) % 1000 / 250;
  const rebel = [...byNation].filter(([owner, ids]) => ids.length >= 2 && world.nations.some((n) => n.id === owner && isNationActive(n)))
    .sort((a, b) => rebelScore(b[0], b[1]) - rebelScore(a[0], a[1]) || a[0].localeCompare(b[0]))[0];
  if (!rebel) return;
  // A nation that holds the whole faith splits it only in part, so the old church survives.
  const seceding = rebel[1].length === (counts.get(parent.id) ?? 0)
    ? [...rebel[1]].sort((a, b) => identityHash(`${seed}:split:${year}:${a}`) - identityHash(`${seed}:split:${year}:${b}`)).slice(0, Math.max(2, Math.floor(rebel[1].length / 2))) : rebel[1];
  state.lastFoundingYear = year;
  const number = state.nextNumber++;
  const religion: Religion = { id: `religion-${number}`, name: nameNewReligion(world, state, parent, number), family: parent.family, parentId: parent.id,
    founder: drawRulerName(world, `${rebel[0]}:reformer`, number), foundedYear: year, kind: "schism", holyCity: seceding[0], zeal: Math.min(95, parent.zeal + 15) };
  state.byId.set(religion.id, religion);
  state.holyOwner.set(religion.id, rebel[0]);
  addGreatPerson(world, { name: religion.founder, kind: "prophet", nationId: rebel[0], birthYear: year, diesYear: year + 30, religionId: religion.id });
  for (const id of seceding) state.district.set(id, religion.id);
  state.version += 1;
  recordSimulationEvent(world, { category: "politics", nationIds: [rebel[0]],
    message: `Schism in ${rebel[0]}: ${religion.founder} breaks from ${parent.name} and founds ${religion.name}.` });
}

function frictionAtHome(world: WorldState, state: ReligionState): void {
  // Zealous states with large minorities at home strain their own order.
  const owners = getOwnerByMesoId(world);
  const perNation = new Map<NationId, Map<string, number>>();
  for (const [id, owner] of owners) {
    const religionId = state.district.get(id);
    if (!religionId) continue;
    const counts = perNation.get(owner) ?? new Map<string, number>();
    counts.set(religionId, (counts.get(religionId) ?? 0) + 1);
    perNation.set(owner, counts);
  }
  for (const [nationId, counts] of perNation) {
    const stateFaith = getStateReligion(world, nationId);
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    if (!stateFaith || total < 4 || stateFaith.zeal < HOLY_WAR_MIN_ZEAL) continue;
    const minority = total - (counts.get(stateFaith.id) ?? 0);
    if (minority / total >= 0.3) getDomesticUnrest(world, nationId).pressure = Math.min(100, getDomesticUnrest(world, nationId).pressure + 2 + 4 * minority / total);
  }
}

function proclaimHolyWar(world: WorldState, state: ReligionState, year: number, neighbors: Map<MesoRegionId, MesoRegionId[]>): void {
  const owners = getOwnerByMesoId(world);
  const seed = world.worldSeed ?? 0;
  const pairs = new Map<string, [NationId, NationId]>();
  for (const [id, around] of neighbors) {
    const a = owners.get(id);
    if (!a) continue;
    for (const next of around) {
      const b = owners.get(next);
      if (b && b !== a) pairs.set(`${a}|${b}`, [a, b]);
    }
  }
  for (const [, [a, b]] of [...pairs].sort((x, y) => x[0].localeCompare(y[0]))) {
    const faith = getStateReligion(world, a), enemy = getStateReligion(world, b);
    if (!faith || !enemy || faith.id === enemy.id || faith.zeal < HOLY_WAR_MIN_ZEAL) continue;
    if (![a, b].every((id) => world.nations.some((nation) => nation.id === id && isNationActive(nation)))) continue;
    // Heresy and a lost holy city enrage the faithful the most.
    const heresy = enemy.parentId === faith.id || faith.parentId === enemy.id ? 0.3 : 0;
    const holyCityLost = faith.holyCity && owners.get(faith.holyCity) === b ? 0.45 : 0;
    const motive = faith.zeal / 100 * 0.5 + heresy + holyCityLost;
    if (identityHash(`${seed}:holy-war:${year}:${a}:${b}`) % 1000 >= motive * 90) continue;
    if (!startDiplomaticWar(world, a, b, "holy-war")) continue;
    state.holyWars.push({ aggressor: a, defender: b, faithId: faith.id, enemyFaithId: enemy.id });
    recordSimulationEvent(world, { category: "military", nationIds: [a, b],
      message: `Holy war: ${a} takes up arms against ${b} in the name of ${faith.name}.` });
    return;
  }
}

/** Resolves holy wars that have ended: the victor's faith is forced on conquered districts and both faiths feel the outcome. */
function settleHolyWars(world: WorldState, state: ReligionState): void {
  const owners = getOwnerByMesoId(world);
  state.holyWars = state.holyWars.filter((holyWar) => {
    if (world.wars.some((war) => !war.isTest && ((war.aggressorId === holyWar.aggressor && war.defenderId === holyWar.defender) || (war.aggressorId === holyWar.defender && war.defenderId === holyWar.aggressor)))) return true;
    const faith = state.byId.get(holyWar.faithId), enemy = state.byId.get(holyWar.enemyFaithId);
    if (!faith || !enemy) return false;
    const conquered = [...state.district].filter(([id, religionId]) => religionId === enemy.id && owners.get(id) === holyWar.aggressor).map(([id]) => id).sort();
    const forced = conquered.slice(0, Math.ceil(conquered.length / 2));
    for (const id of forced) convertDistrict(world, state, id, faith);
    // Victory emboldens the conquering faith; the defeated faith is hardened by martyrdom.
    faith.zeal = Math.min(95, faith.zeal + (forced.length ? 10 : -5));
    enemy.zeal = Math.min(95, enemy.zeal + (forced.length ? 6 : 0));
    if (forced.length) recordSimulationEvent(world, { category: "military", nationIds: [holyWar.aggressor, holyWar.defender],
      message: `Holy war ended: ${holyWar.aggressor} forced ${forced.length} district${forced.length === 1 ? "" : "s"} of ${enemy.name} to adopt ${faith.name} against ${holyWar.defender}.` });
    return false;
  });
}

/**
 * Advances the world's religions once per in-world year: districts convert, prophets and schisms found new faiths,
 * holy cities change hands and zealous states may proclaim a holy war.
 *
 * @param world World to update.
 */
export function updateReligions(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world), state = getReligionState(world);
  if (state.lastYear === year) return;
  state.lastYear = year;
  const neighbors = landNeighbors(world), versionBefore = state.version;
  syncDistrictFamilies(world, state, neighbors);
  spreadReligions(world, state, year, neighbors);
  watchHolyCities(world, state);
  reviewZeal(world, state, year);
  foundProphecy(world, state, year, neighbors);
  splitSchism(world, state, year);
  frictionAtHome(world, state);
  settleHolyWars(world, state);
  proclaimHolyWar(world, state, year, neighbors);
  if (state.version !== versionBefore) world.populationRevision = (world.populationRevision ?? 0) + 1;
}
