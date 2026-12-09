// Gives every nation a named ruler whose reign, epithet and succession become part of the world's story.
import { recordEventMark } from "./outbreaks";
import { holdCoronation } from "./coronation";
import { raisePretender, updatePretender } from "./pretenders";
import { fragmentEmpire, pickBreakawayDistricts, reviewRealmUnrest } from "./imperial-fragmentation";
import { foundBreakawayNation } from "./nation-founding";
import { establishRevolutionaryGovernment } from "./politics";
import { declareWar } from "./war-state";
import { getRelation, proposeTreaty, relationKey } from "./diplomacy";
import { startDiplomaticWar } from "./diplomatic-crises";
import { getGovernmentForm, isElectedForm } from "./government-forms";
import { identityHash } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { getWeatherYear } from "./harvest-weather";
import { getDomesticUnrest } from "./domestic-unrest";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { convertGovernmentSystem } from "./politics";
import { getSubjectOverlord, installSubjectGovernment } from "./subject-governments";
import { findWar } from "./war-state";
import { getRulerRapport, NOTABLE_RAPPORT } from "./ruler-rapport";
import { getAdjacentNationPairs } from "./world-cache";
import { createDoctrineCharacter, getNationCharacter, NATIONAL_DOCTRINES, type NationalDoctrine } from "./nation-character";
import type { NationRuntime } from "./nation-runtime";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Epithets a ruler can earn, from the reign's record. */
export const RULER_EPITHETS = ["unlucky", "conqueror", "hapless", "builder", "wise", "steady"] as const;

/** One epithet key. */
export type RulerEpithet = (typeof RULER_EPITHETS)[number];

/** English display text of each epithet. */
export const RULER_EPITHET_NAMES: Readonly<Record<RulerEpithet, string>> = {
  unlucky: "Unlucky", conqueror: "Conqueror", hapless: "Hapless", builder: "Builder", wise: "Wise", steady: "Steady",
};

/** A ruler and the state of the nation when the reign began. */
export interface Ruler {
  name: string;
  enthronedYear: number;
  diesYear: number;
  startLand: number;
  startWonders: number;
  startCapitalFalls: number;
  startResearch: number;
  /** Capital falls already accounted for. */
  seenCapitalFalls?: number;
  /** Year a child ruler comes of age; absent for adult rulers. */
  regencyUntilYear?: number;
  /** Name of the regent who governs until then. */
  regent?: string;
}

/** Years of reign after which a ruler's death unsettles the realm, and the unrest it adds. */
export const LONG_REIGN_YEARS = 30;
export const LONG_REIGN_UNREST = 10;

/** Share of calm hereditary successions (percent) in which the heir is a child under a regency. */
export const REGENCY_PERCENT = 20;
/** Years a regency lasts. */
export const REGENCY_YEARS = 4;
/** Slow ticks per in-world year. */
const SLOW_TICKS_PER_YEAR = 36;

/** Shortest and longest reign length in years is MIN + a draw below SPAN. */
export const REIGN_MIN_YEARS = 10;
export const REIGN_SPAN_YEARS = 30;

/** Term length in years of elected heads of state (republics and federations). */
export const TERM_MIN_YEARS = 4;
export const TERM_SPAN_YEARS = 5;

/** Share of elections (percent) that are bitterly contested. */
export const CONTESTED_ELECTION_PERCENT = 8;

/** Share of successions (percent) that are disputed. */
export const DISPUTED_SUCCESSION_PERCENT = 15;

/** Domestic unrest pressure a disputed succession adds. */
export const DISPUTED_SUCCESSION_UNREST = 30;

const FIRST_PARTS = ["Al", "Bel", "Cor", "Dar", "Eld", "Fen", "Gar", "Hal", "Ith", "Jor", "Kes", "Lor", "Mar", "Nor", "Ors", "Per", "Quin", "Ron", "Sar", "Tor", "Ul", "Vel", "Wyn", "Yar", "Zan"];
const SECOND_PARTS = ["an", "ric", "wen", "dis", "mund", "ra", "vik", "len", "gar", "thos", "mir", "sel"];

/**
 * Draws a ruler name deterministically.
 *
 * @param world World whose seed drives the draw.
 * @param nationId Nation the ruler serves.
 * @param index Ordinal of the ruler within the nation.
 * @returns A Latin-alphabet name.
 */
export function drawRulerName(world: WorldState, nationId: string, index: number): string {
  const hash = identityHash(`${world.worldSeed ?? 0}:${nationId}:ruler:${index}`);
  return `${FIRST_PARTS[hash % FIRST_PARTS.length]}${SECOND_PARTS[(hash >>> 8) % SECOND_PARTS.length]}`;
}

function researchTotal(world: WorldState, nation: NationRuntime): number {
  return Object.values(world.research?.byNationId.get(nation.id)?.levels ?? {}).reduce((sum, level) => sum + level, 0);
}

export function crownPretender(world: WorldState, nation: NationRuntime, name: string, backerId: NationId, year: number): void {
  const ruler = createRuler(world, nation, nation.rulerCount ?? 1, year);
  ruler.name = name;
  nation.rulerCount = (nation.rulerCount ?? 1) + 1;
  nation.ruler = ruler;
  changeDynasty(world, nation, year);
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (unrest) unrest.pressure = Math.max(0, unrest.pressure - PRETENDER_CROWN_RELIEF);
  const relation = getRelation(world, nation.id, backerId);
  relation.opinion = Math.min(100, relation.opinion + 30);
  relation.trust = Math.min(100, relation.trust + 20);
  proposeTreaty(world, nation.id, backerId, "dynastic");
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id, backerId],
    message: `Pretender crowned in ${nation.id}: ${name} takes the throne with the backing of ${backerId}.` });
}

/** Unrest a crowned pretender calms by ending the dispute. */
const PRETENDER_CROWN_RELIEF = 20;

function createRuler(world: WorldState, nation: NationRuntime, index: number, year: number): Ruler {
  const draw = identityHash(`${world.worldSeed ?? 0}:${nation.id}:reign:${index}`);
  const reign = isElectedForm(getGovernmentForm(world, nation)) ? TERM_MIN_YEARS + draw % TERM_SPAN_YEARS : REIGN_MIN_YEARS + draw % REIGN_SPAN_YEARS;
  return { name: drawRulerName(world, nation.id, index), enthronedYear: year, diesYear: year + reign, startLand: nation.macroRegionIds.length,
    startWonders: nation.wonders?.length ?? 0, startCapitalFalls: nation.capitalFallCount, startResearch: researchTotal(world, nation) };
}

/**
 * Judges a finished reign and names the epithet it earned.
 *
 * @param world World to read.
 * @param nation Nation that was ruled.
 * @param ruler The ruler whose reign ended.
 * @returns The epithet that best matches the record.
 */
export function judgeReign(world: WorldState, nation: NationRuntime, ruler: Ruler): RulerEpithet {
  const land = nation.macroRegionIds.length;
  if (nation.capitalFallCount > ruler.startCapitalFalls) return "unlucky";
  if (land >= ruler.startLand * 1.3) return "conqueror";
  if (land <= ruler.startLand * 0.7) return "hapless";
  if ((nation.wonders?.length ?? 0) > ruler.startWonders) return "builder";
  if (researchTotal(world, nation) >= ruler.startResearch + 4) return "wise";
  return "steady";
}

/** Share of heirs (percent) who steer the nation toward a new doctrine. */
export const DOCTRINE_SHIFT_PERCENT = 40;

/** Share of heirs (percent) who shift doctrine after a remarkable reign, and the doctrines such a legacy favors. */
export const LEGACY_SHIFT_PERCENT = 65;
export const LEGACY_DOCTRINES: Partial<Record<RulerEpithet, readonly NationalDoctrine[]>> = {
  conqueror: ["expansionist", "pragmatist"],
  hapless: ["guardian", "isolationist"],
  unlucky: ["guardian", "isolationist"],
  builder: ["merchant", "technocrat"],
  wise: ["technocrat", "guardian"],
};

/**
 * May steer the nation toward a new doctrine; a remarkable reign makes a shift likelier and pulls it toward the lesson learned.
 *
 * @param world World to update.
 * @param nation Nation with a new heir.
 * @param heirName Name of the heir.
 * @param legacy Epithet of the previous ruler, when the reign ended naturally.
 */
function maybeShiftDoctrine(world: WorldState, nation: NationRuntime, heirName: string, legacy?: RulerEpithet): void {
  const roll = identityHash(`${world.worldSeed ?? 0}:${nation.id}:doctrine:${nation.rulerCount}`);
  const favored = legacy ? LEGACY_DOCTRINES[legacy] : undefined;
  if (roll % 100 >= (favored ? LEGACY_SHIFT_PERCENT : DOCTRINE_SHIFT_PERCENT)) return;
  const current = getNationCharacter(world, nation.id).doctrine;
  const lessons = favored?.filter((doctrine) => doctrine !== current) ?? [];
  const options = lessons.length ? lessons : NATIONAL_DOCTRINES.filter((doctrine) => doctrine !== current);
  const next = options[(roll >>> 8) % options.length]!;
  nation.character = createDoctrineCharacter(next);
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Doctrine shift in ${nation.id}: ${heirName} turns the nation toward the ${next} path.` });
}

/** Share of related houses (percent) that go to war over a disputed throne. */
export const SUCCESSION_CLAIM_PERCENT = 50;

/**
 * Lets a royal in-law of a nation in a disputed succession go to war to press a claim.
 *
 * @param world World to update.
 * @param nation Nation whose throne is disputed.
 */
function pressSuccessionClaims(world: WorldState, nation: NationRuntime): void {
  for (const other of world.nations) {
    if (other.id === nation.id || !isNationActive(other)) continue;
    const relation = world.diplomacy?.relations.get(relationKey(nation.id, other.id));
    if (!relation?.treaties.some((treaty) => treaty.type === "dynastic" && treaty.expiresAtSlowTick > world.time.slowTick)) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${other.id}:claim:${nation.id}:${world.time.fastTick}`) % 100 >= SUCCESSION_CLAIM_PERCENT) continue;
    if (startDiplomaticWar(world, other.id, nation.id, "succession")) return;
  }
}

/** Unrest pressure above which a disputed succession can topple the form of government. */
export const REGIME_CHANGE_UNREST = 65;

/** Share of such crises (percent) that change the regime. */
export const REGIME_CHANGE_PERCENT = 40;

/**
 * Lets a disputed succession amid heavy unrest topple a monarchy into a republic, or a strongman crown himself over a republic.
 *
 * @param world World to update.
 * @param nation Nation in crisis.
 * @param pressure Its domestic unrest pressure after the dispute.
 */
function changeGovernmentAfterCrisis(world: WorldState, nation: NationRuntime, pressure: number): void {
  const politics = nation.politics;
  if (!politics || pressure < REGIME_CHANGE_UNREST ||
    identityHash(`${world.worldSeed ?? 0}:${nation.id}:regime:${world.time.fastTick}`) % 100 >= REGIME_CHANGE_PERCENT) return;
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (politics.system === "monarchy") {
    convertGovernmentSystem(world, nation, "democracy");
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Regime change in ${nation.id}: the monarchy falls and a republic is proclaimed.` });
  } else if (getNationCharacter(world, nation.id).aggression >= 0.5) {
    convertGovernmentSystem(world, nation, "monarchy");
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Regime change in ${nation.id}: a strongman seizes the crown and the republic ends.` });
  } else return;
  if (unrest) unrest.pressure = Math.max(0, unrest.pressure - 30);
}

/** Tension a ruler feud adds between the two nations. */
export const FEUD_TENSION = 15;

/**
 * Announces a friendship or feud between a new ruler and the ruler of a land neighbor.
 *
 * @param world World to update.
 * @param nation Nation whose ruler has just changed.
 */
function announceRapport(world: WorldState, nation: NationRuntime): void {
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const otherId = a === nation.id ? b : b === nation.id ? a : null;
    const other = otherId ? world.nations.find((item) => item.id === otherId) : undefined;
    if (!other?.ruler || !isNationActive(other)) continue;
    const rapport = getRulerRapport(world, nation, other);
    if (Math.abs(rapport) < NOTABLE_RAPPORT) continue;
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [nation.id, other.id],
      message: `Ruler ${rapport > 0 ? "friendship" : "feud"}: ${nation.ruler!.name} of ${nation.id} and ${other.ruler.name} of ${other.id}.` });
    // Friendly rulers seal it with a royal marriage; feuding rulers raise tension at the border.
    if (rapport > 0) proposeTreaty(world, nation.id, other.id, "dynastic");
    else getRelation(world, nation.id, other.id).tension += FEUD_TENSION;
    return;
  }
}

/** Share of ordinary successions (percent) in which a stronger royal in-law inherits the crown. */
export const PERSONAL_UNION_PERCENT = 10;

/**
 * Lets the crown pass to a stronger royal in-law, turning the nation into a subject of the in-law's realm.
 *
 * @param world World to update.
 * @param nation Nation whose ruler has just changed.
 * @returns True when a personal union was formed.
 */
function formPersonalUnion(world: WorldState, nation: NationRuntime): boolean {
  if (nation.politics?.system !== "monarchy" || getSubjectOverlord(world, nation.id) || nation.subjectGovernment) return false;
  for (const other of world.nations) {
    if (other.id === nation.id || !isNationActive(other) || other.politics?.system !== "monarchy" || other.subjectGovernment ||
      getSubjectOverlord(world, other.id) || other.macroRegionIds.length <= nation.macroRegionIds.length) continue;
    const relation = world.diplomacy?.relations.get(relationKey(nation.id, other.id));
    if (!relation?.treaties.some((treaty) => treaty.type === "dynastic" && treaty.expiresAtSlowTick > world.time.slowTick)) continue;
    if (findWar(world.wars, nation.id, other.id)) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:union:${world.time.fastTick}`) % 100 >= PERSONAL_UNION_PERCENT) continue;
    installSubjectGovernment(world, other.id, nation.id);
    recordSimulationEvent(world, { category: "politics", nationIds: [other.id, nation.id],
      message: `Personal union: the crown of ${nation.id} passes to the house of ${other.id}.` });
    return true;
  }
  return false;
}

/**
 * Maybe makes the new heir a child: a regent governs, the nation avoids declaring wars until the ruler comes of age.
 *
 * @param world World to update.
 * @param nation Nation with the new heir.
 * @param heir The heir who just took the throne.
 * @param year Current in-world year.
 */
function beginRegency(world: WorldState, nation: NationRuntime, heir: Ruler, year: number): void {
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:regency:${world.time.fastTick}`) % 100 >= REGENCY_PERCENT) return;
  heir.regencyUntilYear = year + REGENCY_YEARS;
  emboldenVassals(world, nation);
  heir.regent = drawRulerName(world, `${nation.id}:regent`, identityHash(`${nation.id}:${year}`) % 1000);
  if (Number.isFinite(nation.nextWarDeclarationTick)) {
    nation.nextWarDeclarationTick = Math.max(nation.nextWarDeclarationTick, world.time.slowTick + REGENCY_YEARS * SLOW_TICKS_PER_YEAR);
  }
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Regency in ${nation.id}: child ruler ${heir.name} reigns under regent ${heir.regent}.` });
}

/** Share of disputed successions (percent) that end the reigning house. */
export const DYNASTY_CHANGE_PERCENT = 40;

/**
 * Starts a new ruling house in a hereditary nation, chronicling the end of the old one.
 *
 * @param world World to update.
 * @param nation Nation whose house changes.
 * @param year Current in-world year.
 */
export function changeDynasty(world: WorldState, nation: NationRuntime, year: number): void {
  if (isElectedForm(getGovernmentForm(world, nation))) return;
  const old = nation.dynasty;
  const index = (old?.index ?? 0) + 1;
  const house = drawRulerName(world, `${nation.id}:house`, index);
  nation.dynasty = { house, sinceYear: year, index };
  if (old) recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Dynasty change in ${nation.id}: the House of ${old.house} ends after ${Math.max(1, year - old.sinceYear)} years and the House of ${house} takes the throne.` });
}

/** Unrest pressure an overlord's succession crisis adds to each of its subjects. */
export const VASSAL_EMBOLDEN_UNREST = 20;

/**
 * Lets a shaky throne embolden the nations that are its subjects.
 *
 * @param world World to update.
 * @param nation Overlord whose crown is disputed or held by a child.
 */
function emboldenVassals(world: WorldState, nation: NationRuntime): void {
  const vassals = world.nations.filter((other) => isNationActive(other) && getSubjectOverlord(world, other.id) === nation.id);
  if (!vassals.length) return;
  for (const vassal of vassals) {
    const unrest = world.domesticUnrest?.byNationId.get(vassal.id);
    if (unrest) unrest.pressure = Math.min(100, unrest.pressure + VASSAL_EMBOLDEN_UNREST);
  }
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id, ...vassals.slice(0, 2).map((vassal) => vassal.id)],
    message: `Vassals stir: the shaky crown of ${nation.id} emboldens ${vassals.slice(0, 3).map((vassal) => vassal.id).join(", ")}.` });
}

/** Share of monarchies (percent) whose crown is elective, and the dispute share of an election. */
export const ELECTIVE_MONARCHY_PERCENT = 25;
export const ELECTION_DISPUTE_PERCENT = 8;

/**
 * Tells whether a nation's crown is chosen by electors instead of inherited.
 *
 * @param world World that names the seed and form of government.
 * @param nation Nation to test.
 * @returns True for kingdoms and empires whose seeded constitution is elective.
 */
export function isElectiveMonarchy(world: WorldState, nation: NationRuntime): boolean {
  const form = getGovernmentForm(world, nation);
  return (form === "kingdom" || form === "empire") && identityHash(`${world.worldSeed ?? 0}:${nation.id}:elective`) % 100 < ELECTIVE_MONARCHY_PERCENT;
}

export function installHeir(world: WorldState, nation: NationRuntime, year: number, disputePercent: number, legacy?: RulerEpithet): void {
  const elective = isElectiveMonarchy(world, nation);
  if (elective) disputePercent = Math.min(disputePercent, ELECTION_DISPUTE_PERCENT);
  const heir = createRuler(world, nation, nation.rulerCount ?? 1, year);
  nation.rulerCount = (nation.rulerCount ?? 1) + 1;
  nation.ruler = heir;
  announceRapport(world, nation);
  maybeShiftDoctrine(world, nation, heir.name, legacy);
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:dispute:${world.time.fastTick}`) % 100 < disputePercent) {
    const unrest = world.domesticUnrest?.byNationId.get(nation.id);
    if (unrest) unrest.pressure = Math.min(100, unrest.pressure + DISPUTED_SUCCESSION_UNREST);
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Succession dispute in ${nation.id}: ${heir.name} claims the throne amid unrest.` });
    pressSuccessionClaims(world, nation);
    emboldenVassals(world, nation);
    if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:house:${world.time.fastTick}`) % 100 < DYNASTY_CHANGE_PERCENT) changeDynasty(world, nation, year);
    if (!isElectedForm(getGovernmentForm(world, nation))) raisePretender(world, nation, year, nation.rulerCount ?? 1);
    if (!fragmentEmpire(world, nation)) changeGovernmentAfterCrisis(world, nation, unrest?.pressure ?? 0);
  } else {
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: elective ? `Elective succession in ${nation.id}: ${heir.name} is chosen by the electors.` : `Succession in ${nation.id}: ${heir.name} takes the throne.` });
    holdCoronation(world, nation);
    if (!elective && !formPersonalUnion(world, nation) && !isElectedForm(getGovernmentForm(world, nation))) beginRegency(world, nation, heir, year);
  }
}

/** Share of fallen capitals (percent) in which the ruler is killed. */
export const RULER_SLAIN_PERCENT = 35;

/** Share of successions (percent) disputed after a ruler is slain. */
export const SLAIN_DISPUTE_PERCENT = 60;

/** Years on the throne that earn a jubilee, and the unrest it soothes. */
export const JUBILEE_YEARS = 20;
export const JUBILEE_RELIEF = 10;

/**
 * Celebrates a ruler's jubilee, which calms the realm for a while.
 *
 * @param world World to update.
 * @param nation Nation whose ruler may reach the milestone.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 */
function celebrateJubilee(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): void {
  if (year - ruler.enthronedYear !== JUBILEE_YEARS) return;
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (unrest) unrest.pressure = Math.max(0, unrest.pressure - JUBILEE_RELIEF);
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Jubilee in ${nation.id}: ${ruler.name} marks ${JUBILEE_YEARS} years on the throne.` });
}

/**
 * Lets a ruler die when the capital falls, which a war can do between the yearly checks.
 *
 * @param world World to update.
 * @param nation Nation whose capital may have fallen.
 * @param ruler The reigning ruler.
 */
function checkRulerSlain(world: WorldState, nation: NationRuntime, ruler: Ruler): void {
  const seen = ruler.seenCapitalFalls ?? ruler.startCapitalFalls;
  if (nation.capitalFallCount <= seen) return;
  ruler.seenCapitalFalls = nation.capitalFallCount;
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:slain:${nation.capitalFallCount}`) % 100 >= RULER_SLAIN_PERCENT) return;
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Ruler slain in ${nation.id}: ${ruler.name} fell as the capital was taken.` });
  installHeir(world, nation, getWeatherYear(world), SLAIN_DISPUTE_PERCENT);
}

/** Yearly chance (percent) that a ruler is assassinated, and the multiplier when a feuding neighbor exists. */
export const ASSASSINATION_PERCENT = 1;
export const FEUD_ASSASSINATION_FACTOR = 5;
/** Share of assassinations (percent) that lead to a disputed succession. */
export const ASSASSINATION_DISPUTE_PERCENT = 60;
/** Opinion and tension a public accusation costs and adds. */
export const ACCUSATION_OPINION_LOSS = 30;
export const ACCUSATION_TENSION = 30;

/**
 * Finds the adjacent nation whose ruler most bitterly feuds with this nation's ruler.
 *
 * @param world World to read.
 * @param nation Nation whose ruler may be murdered.
 * @returns The suspect, or undefined when no neighbor's ruler is a notable enemy.
 */
function findFeudingNeighbor(world: WorldState, nation: NationRuntime): NationRuntime | undefined {
  let worst: { other: NationRuntime; rapport: number } | undefined;
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const otherId = a === nation.id ? b : b === nation.id ? a : null;
    const other = otherId ? world.nations.find((item) => item.id === otherId) : undefined;
    if (!other?.ruler || !isNationActive(other)) continue;
    const rapport = getRulerRapport(world, nation, other);
    if (rapport <= -NOTABLE_RAPPORT && (!worst || rapport < worst.rapport)) worst = { other, rapport };
  }
  return worst?.other;
}

/**
 * May murder the ruler; when a feuding neighbor exists, it is likelier and the nation blames that neighbor.
 *
 * @param world World to update.
 * @param nation Nation whose ruler may be assassinated.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 * @returns True when the ruler was assassinated and an heir installed.
 */
function checkAssassination(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): boolean {
  const suspect = findFeudingNeighbor(world, nation);
  const percent = ASSASSINATION_PERCENT * (suspect ? FEUD_ASSASSINATION_FACTOR : 1);
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:assassin:${year}`) % 100 >= percent) return false;
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Ruler assassinated in ${nation.id}: ${ruler.name} was murdered.` });
  if (suspect) {
    const relation = getRelation(world, nation.id, suspect.id);
    relation.opinion = Math.max(-100, relation.opinion - ACCUSATION_OPINION_LOSS);
    relation.tension += ACCUSATION_TENSION;
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [nation.id, suspect.id],
      message: `Assassination blamed: ${nation.id} accuses ${suspect.id} of murdering its ruler.` });
  }
  installHeir(world, nation, year, ASSASSINATION_DISPUTE_PERCENT);
  return true;
}

/** Yearly chance (percent) that a ruler dies in an accident, and the share of such successions that are disputed. */
export const MISHAP_PERCENT = 1;
export const MISHAP_DISPUTE_PERCENT = 20;

const MISHAPS = ["a hunting accident", "a fall from a horse", "a sudden fever", "a collapsed balcony"] as const;

/**
 * Lets a ruler die by accident before the natural end of the reign.
 *
 * @param world World to update.
 * @param nation Nation whose ruler may meet with an accident.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 * @returns True when the ruler died.
 */
function checkMishap(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): boolean {
  const seed = `${world.worldSeed ?? 0}:${nation.id}:mishap:${year}`;
  if (identityHash(seed) % 100 >= MISHAP_PERCENT) return false;
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Ruler mishap in ${nation.id}: ${ruler.name} died of ${MISHAPS[identityHash(`${seed}:kind`) % MISHAPS.length]}.` });
  installHeir(world, nation, year, MISHAP_DISPUTE_PERCENT);
  return true;
}

/** Unrest pressure at which a hereditary ruler may abdicate, the yearly chance (percent), and the relief it brings. */
export const ABDICATION_UNREST = 70;
export const ABDICATION_PERCENT = 12;
export const ABDICATION_RELIEF = 20;

/**
 * Lets a hereditary ruler facing a restless realm step down in favor of an heir, which calms the nation.
 *
 * @param world World to update.
 * @param nation Nation whose ruler may abdicate.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 * @returns True when the ruler abdicated.
 */
function checkAbdication(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): boolean {
  if (isElectedForm(getGovernmentForm(world, nation))) return false;
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (!unrest || unrest.pressure < ABDICATION_UNREST ||
    identityHash(`${world.worldSeed ?? 0}:${nation.id}:abdicate:${year}`) % 100 >= ABDICATION_PERCENT) return false;
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Abdication in ${nation.id}: ${ruler.name} steps down amid unrest.` });
  unrest.pressure = Math.max(0, unrest.pressure - ABDICATION_RELIEF);
  installHeir(world, nation, year, 0);
  return true;
}

/** Unrest band, yearly chance (percent) and relief of a monarch's concessions, and the share (percent) that grant a constitution. */
export const REFORM_MIN_UNREST = 50;
export const REFORM_MAX_UNREST = 80;
export const REFORM_PERCENT = 6;
export const REFORM_RELIEF = 25;
export const CONSTITUTION_PERCENT = 40;

/**
 * Lets a monarch facing a restless realm concede reforms before revolt breaks out, sometimes granting a constitution.
 *
 * @param world World to update.
 * @param nation Nation whose monarch may reform.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 * @returns True when a reform was made.
 */
export function checkReform(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): boolean {
  if (nation.politics?.system !== "monarchy" || isElectedForm(getGovernmentForm(world, nation))) return false;
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (!unrest || unrest.pressure < REFORM_MIN_UNREST || unrest.pressure > REFORM_MAX_UNREST ||
    identityHash(`${world.worldSeed ?? 0}:${nation.id}:reform:${year}`) % 100 >= REFORM_PERCENT) return false;
  unrest.pressure = Math.max(0, unrest.pressure - REFORM_RELIEF);
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:constitution:${year}`) % 100 < CONSTITUTION_PERCENT) {
    convertGovernmentSystem(world, nation, "democracy");
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Constitutional reform in ${nation.id}: ${ruler.name} grants a constitution and the monarchy gives way to a republic.` });
  } else recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Reform in ${nation.id}: ${ruler.name} concedes new rights to calm the restless realm.` });
  return true;
}

/** Unrest, yearly chance (percent) and relief of a military coup. */
export const COUP_UNREST = 65;
export const COUP_PERCENT = 8;
export const COUP_RELIEF = 15;

/** Share of coups (percent) that split the army into civil war, and the unrest the split adds. */
export const COUP_CIVIL_WAR_PERCENT = 75;
export const COUP_CIVIL_WAR_UNREST = 15;

/**
 * Lets a general overthrow the ruler of a nation in deep unrest, whatever its government, and install a new strongman.
 *
 * @param world World to update.
 * @param nation Nation whose ruler may be overthrown.
 * @param ruler The reigning ruler.
 * @param year Current in-world year.
 * @returns True when the ruler was overthrown.
 */
function checkCoup(world: WorldState, nation: NationRuntime, ruler: Ruler, year: number): boolean {
  const unrest = world.domesticUnrest?.byNationId.get(nation.id);
  if (!unrest || unrest.pressure < COUP_UNREST ||
    identityHash(`${world.worldSeed ?? 0}:${nation.id}:coup:${year}`) % 100 >= COUP_PERCENT) return false;
  const strongman = createRuler(world, nation, nation.rulerCount ?? 1, year);
  nation.rulerCount = (nation.rulerCount ?? 1) + 1;
  // Most coups split the army: the general holds a province and the realm falls into civil war.
  const districts = identityHash(`${world.worldSeed ?? 0}:${nation.id}:coup-civil:${year}`) % 100 < COUP_CIVIL_WAR_PERCENT
    ? pickBreakawayDistricts(world, nation) : [];
  const rebels = districts.length ? foundBreakawayNation(world, nation, districts) : null;
  if (rebels) {
    rebels.ruler = strongman;
    establishRevolutionaryGovernment(world, nation, rebels);
    if (unrest) unrest.pressure = Math.min(100, unrest.pressure + COUP_CIVIL_WAR_UNREST);
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id, rebels.id],
      message: `Coup attempt in ${nation.id}: General ${strongman.name} rose against ${ruler.name}, and civil war began as ${rebels.id} took ${districts.length} districts.` });
    const war = declareWar(world.wars, rebels.id, nation.id, world.time.fastTick);
    if (war) war.cause = "succession";
    return true;
  }
  nation.ruler = strongman;
  recordEventMark(world, { kind: "coup", fromId: nation.capitalMesoId });
  unrest.pressure = Math.max(0, unrest.pressure - COUP_RELIEF);
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Coup in ${nation.id}: General ${strongman.name} seized power from ${ruler.name}.` });
  announceRapport(world, nation);
  return true;
}

/**
 * Ages every nation's ruler once a year: the old ruler dies with an epithet and an heir takes the throne, sometimes in dispute.
 *
 * @param world World to update.
 */
export function updateRulers(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  for (const nation of world.nations) {
    if (nation.ruler && isNationActive(nation)) checkRulerSlain(world, nation, nation.ruler);
    if (!isNationActive(nation) || nation.rulerCheckYear === year) continue;
    nation.rulerCheckYear = year;
    updatePretender(world, nation, year);
    const ruler = nation.ruler;
    if (!ruler) {
      // Rulers already on the throne at the start have reigned for some years.
      const served = identityHash(`${world.worldSeed ?? 0}:${nation.id}:served`) % REIGN_MIN_YEARS;
      nation.ruler = createRuler(world, nation, 0, year);
      nation.ruler.enthronedYear = year - served;
      nation.ruler.diesYear -= served;
      nation.rulerCount = 1;
      continue;
    }
    if (ruler.regencyUntilYear !== undefined && year >= ruler.regencyUntilYear) {
      delete ruler.regencyUntilYear;
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Coming of age in ${nation.id}: ${ruler.name} takes the reins from regent ${ruler.regent}.` });
      delete ruler.regent;
    }
    if (year < ruler.diesYear) {
      celebrateJubilee(world, nation, ruler, year);
      if (!checkMishap(world, nation, ruler, year) && !checkAssassination(world, nation, ruler, year) && !checkAbdication(world, nation, ruler, year) && !checkReform(world, nation, ruler, year) && !checkCoup(world, nation, ruler, year)) reviewRealmUnrest(world, nation);
      continue;
    }
    const epithet = judgeReign(world, nation, ruler);
    const reign = Math.max(1, year - ruler.enthronedYear);
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Ruler died in ${nation.id}: ${ruler.name} the ${RULER_EPITHET_NAMES[epithet]} after ${reign} years.` });
    if (reign >= LONG_REIGN_YEARS && hasPoliticalTurbulence(world)) {
      const unrest = getDomesticUnrest(world, nation.id);
      unrest.pressure = Math.min(100, unrest.pressure + LONG_REIGN_UNREST);
      recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
        message: `Long reign ends in ${nation.id}: after ${reign} years on the throne, the realm is uneasy without its ruler.` });
    }
    installHeir(world, nation, year, isElectedForm(getGovernmentForm(world, nation)) ? CONTESTED_ELECTION_PERCENT : DISPUTED_SUCCESSION_PERCENT, epithet);
  }
}
