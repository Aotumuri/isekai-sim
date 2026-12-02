// Groups freshly annexed districts into governorates under a governor, who may bring them into line, lose them to revolt, or concede self-rule.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { getRelation } from "./diplomacy";
import { recognizeBreakawayState } from "./breakaway-recognition";
import { foundBreakawayNation } from "./nation-founding";
import type { NationRuntime } from "./nation-runtime";
import { establishRevolutionaryGovernment } from "./politics";
import { declareWar } from "./war-state";
import { getMesoById } from "./world-cache";
import { drawRulerName } from "./rulers";
import { getWeatherYear } from "./harvest-weather";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** A semi-autonomous administration over annexed districts. */
export interface Governorate {
  id: string;
  ownerId: NationId;
  name: string;
  governor: string;
  regionIds: MesoRegionId[];
  /** In-world year the governorate was founded. */
  foundedYear: number;
  /** Self-rule from 0 (direct rule) to 100 (near independence). */
  autonomy: number;
  /** Loyalty to the owner from 0 to 100. */
  loyalty: number;
  revolts: number;
}

/** Annexed districts an owner needs before a governorate is founded. */
export const GOVERNORATE_MIN_DISTRICTS = 3;

/** Resistance below which an annexed district counts as settled. */
export const SETTLED_RESISTANCE = 0.05;

/** Extra yearly resistance relief a governorate gives its districts, scaled by loyalty. */
export const GOVERNORATE_RELIEF = 0.06;

/** Loyalty below which a governorate may revolt, and the yearly chance (percent). */
export const REVOLT_LOYALTY = 30;
export const REVOLT_PERCENT = 60;

/** Resistance a revolt adds back to the governorate's districts. */
export const REVOLT_RESISTANCE = 0.25;

/** Revolts after which a governorate breaks away. */
export const INDEPENDENCE_REVOLTS = 2;

/** Yearly chance (percent) of a nationalist surge that cuts loyalty, and the loyalty it costs. */
export const AGITATION_PERCENT = 40;
export const AGITATION_LOYALTY_LOSS = 60;

/** Domestic unrest pressure a revolt adds to the owner. */
export const REVOLT_UNREST = 25;

const PLACE_FIRST = ["Ash", "Brae", "Cinder", "Dun", "Elm", "Frost", "Gale", "Heath", "Iron", "Kel", "Lark", "Moss", "North", "Oak", "Pine", "Raven", "Stone", "Thorn", "Umber", "Vale", "Wolf"];
const PLACE_SECOND = ["moor", "march", "reach", "mark", "ford", "fell", "hold", "wick", "shire", "land"];

/**
 * Draws a governorate name deterministically.
 *
 * @param world World whose seed drives the draw.
 * @param ownerId Owning nation.
 * @param index Ordinal of the governorate within the world.
 * @returns A Latin-alphabet place name.
 */
export function drawGovernorateName(world: WorldState, ownerId: NationId, index: number): string {
  const hash = identityHash(`${world.worldSeed ?? 0}:${ownerId}:governorate:${index}`);
  return `${PLACE_FIRST[hash % PLACE_FIRST.length]}${PLACE_SECOND[(hash >>> 8) % PLACE_SECOND.length]}`;
}

/**
 * Lists the governorates of a nation.
 *
 * @param world World to read.
 * @param ownerId Owning nation.
 * @returns The nation's governorates.
 */
export function getGovernorates(world: WorldState, ownerId: NationId): Governorate[] {
  return [...(world.governorates?.values() ?? [])].filter((governorate) => governorate.ownerId === ownerId);
}

function averageResistance(world: WorldState, governorate: Governorate): number {
  let total = 0;
  for (const id of governorate.regionIds) total += world.annexations?.get(id)?.resistance ?? 0;
  return total / Math.max(1, governorate.regionIds.length);
}

function foundGovernorates(world: WorldState, year: number): void {
  const governed = new Set([...(world.governorates?.values() ?? [])].flatMap((governorate) => governorate.regionIds));
  const unrulyByOwner = new Map<NationId, MesoRegionId[]>();
  for (const [id, state] of world.annexations ?? []) {
    if (state.resistance < SETTLED_RESISTANCE || governed.has(id)) continue;
    const list = unrulyByOwner.get(state.owner) ?? [];
    list.push(id);
    unrulyByOwner.set(state.owner, list);
  }
  for (const [ownerId, regionIds] of unrulyByOwner) {
    const owner = world.nations.find((nation) => nation.id === ownerId);
    if (!owner || !isNationActive(owner) || regionIds.length < GOVERNORATE_MIN_DISTRICTS) continue;
    const governorates = world.governorates ??= new Map();
    const index = world.nextGovernorateNumber ?? 0;
    world.nextGovernorateNumber = index + 1;
    const governorate: Governorate = { id: `governorate-${index}`, ownerId, name: drawGovernorateName(world, ownerId, index),
      governor: drawRulerName(world, `${ownerId}:governor`, index), regionIds: [...regionIds].sort(), foundedYear: year, autonomy: 20, loyalty: 0, revolts: 0 };
    governorate.loyalty = Math.round(100 * (1 - averageResistance(world, governorate)));
    governorates.set(governorate.id, governorate);
    recordSimulationEvent(world, { category: "politics", nationIds: [ownerId],
      message: `Governorate founded in ${ownerId}: ${governorate.governor} governs ${governorate.name}, ${governorate.regionIds.length} newly annexed districts.` });
  }
}

/**
 * Splits a governorate off as a new nation: by agreement under a cooperative owner, otherwise through a war of independence.
 *
 * @param world World to update.
 * @param governorate The governorate breaking away.
 * @param owner Nation losing the governorate.
 * @returns True when the new nation was founded.
 */
function declareGovernorateIndependence(world: WorldState, governorate: Governorate, owner: NationRuntime): boolean {
  const regions = getMesoById(world);
  const land = governorate.regionIds.filter((id) => regions.get(id)?.type === "land");
  const nation = foundBreakawayNation(world, owner, land);
  if (!nation) return false;
  const newId = nation.id;
  world.governorates!.delete(governorate.id);
  establishRevolutionaryGovernment(world, owner, nation);
  const peaceful = getNationCharacter(world, owner.id).cooperation >= 0.5;
  recordSimulationEvent(world, { category: "politics", nationIds: [owner.id, newId],
    message: peaceful ? `Governorate independence granted in ${owner.id}: ${governorate.name} left as ${newId} by agreement.`
      : `Governorate independence in ${owner.id}: ${governorate.name} declared itself ${newId}.` });
  recognizeBreakawayState(world, owner, nation);
  if (peaceful) {
    const relation = getRelation(world, owner.id, newId);
    relation.opinion = Math.min(100, relation.opinion + 30);
  } else {
    const war = declareWar(world.wars, newId, owner.id, world.time.fastTick);
    if (war) war.cause = "colonial-independence";
  }
  return true;
}

function reviewGovernorate(world: WorldState, governorate: Governorate): void {
  const owner = world.nations.find((nation) => nation.id === governorate.ownerId);
  if (!owner || !isNationActive(owner)) { world.governorates!.delete(governorate.id); return; }
  governorate.regionIds = governorate.regionIds.filter((id) => world.annexations?.get(id)?.owner === governorate.ownerId);
  const resistance = averageResistance(world, governorate);
  if (!governorate.regionIds.length || resistance < SETTLED_RESISTANCE) {
    world.governorates!.delete(governorate.id);
    recordSimulationEvent(world, { category: "politics", nationIds: [governorate.ownerId],
      message: `Governorate integrated in ${governorate.ownerId}: ${governorate.name} becomes an ordinary province.` });
    return;
  }
  // A governorate speeds the districts' settling in proportion to their loyalty.
  for (const id of governorate.regionIds) {
    const state = world.annexations?.get(id);
    if (state) state.resistance = Math.max(0, state.resistance - GOVERNORATE_RELIEF * governorate.loyalty / 100);
  }
  const unrest = world.domesticUnrest?.byNationId.get(owner.id)?.pressure ?? 0;
  const target = 100 * (1 - resistance) + (governorate.autonomy >= 50 ? 10 : 0) - unrest * 0.4;
  governorate.loyalty = Math.max(0, Math.min(100, governorate.loyalty + Math.sign(target - governorate.loyalty) * Math.min(12, Math.abs(target - governorate.loyalty))));
  // Nationalist agitators sometimes rouse a governorate whatever its settled loyalty.
  if (identityHash(`${world.worldSeed ?? 0}:${governorate.id}:agitation:${getWeatherYear(world)}`) % 100 < AGITATION_PERCENT) {
    governorate.loyalty = Math.max(0, governorate.loyalty - AGITATION_LOYALTY_LOSS);
  }
  if (governorate.loyalty >= REVOLT_LOYALTY ||
    identityHash(`${world.worldSeed ?? 0}:${governorate.id}:revolt:${getWeatherYear(world)}`) % 100 >= REVOLT_PERCENT) return;
  governorate.revolts += 1;
  const unrestState = world.domesticUnrest?.byNationId.get(owner.id);
  if (unrestState) unrestState.pressure = Math.min(100, unrestState.pressure + REVOLT_UNREST);
  for (const id of governorate.regionIds) {
    const state = world.annexations?.get(id);
    if (state) state.resistance = Math.min(1, state.resistance + REVOLT_RESISTANCE);
  }
  recordSimulationEvent(world, { category: "politics", nationIds: [governorate.ownerId],
    message: `Governorate revolt in ${governorate.ownerId}: ${governorate.name} rises against governor ${governorate.governor}.` });
  if (governorate.revolts >= INDEPENDENCE_REVOLTS && declareGovernorateIndependence(world, governorate, owner)) return;
  // Cooperative owners concede self-rule; others crack down and appoint a new governor.
  if (getNationCharacter(world, owner.id).cooperation >= 0.5) {
    governorate.autonomy = Math.min(100, governorate.autonomy + 30);
    governorate.loyalty = Math.min(100, governorate.loyalty + 25);
    recordSimulationEvent(world, { category: "politics", nationIds: [governorate.ownerId],
      message: `Governorate self-rule in ${governorate.ownerId}: ${governorate.name} wins wider self-rule.` });
  } else {
    governorate.governor = drawRulerName(world, `${governorate.ownerId}:governor`, identityHash(`${governorate.id}:${governorate.revolts}`) % 1000);
    governorate.loyalty = Math.min(100, governorate.loyalty + 15);
    recordSimulationEvent(world, { category: "politics", nationIds: [governorate.ownerId],
      message: `Governorate crackdown in ${governorate.ownerId}: ${governorate.governor} is appointed to restore order in ${governorate.name}.` });
  }
}

/**
 * Reviews governorates once per in-world year: founds new ones over annexed districts, then lets each settle, revolt or integrate.
 *
 * @param world World to update.
 */
export function updateGovernorates(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world);
  if (world.lastGovernorateYear === year) return;
  world.lastGovernorateYear = year;
  for (const governorate of [...(world.governorates?.values() ?? [])]) reviewGovernorate(world, governorate);
  foundGovernorates(world, year);
}
