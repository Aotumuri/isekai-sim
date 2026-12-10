// Derives a bounded, human-readable world chronicle by diffing observable world state each tick.
import { getWarName } from "./war-names";
import { recordRuin } from "./ruins";
import { getNationName } from "./nation-identity";
import { getWarBlocs } from "./war-blocs";
import { getLandRanking } from "./land-ranking";
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";
import { isNationActive } from "./nation-active";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";
import { getWorldTechEra, TECH_ERAS, type TechEra } from "./tech-era";
import { findHegemon } from "./hegemon";
import { relationKey } from "./diplomacy";
import { getGovernmentForm, HEAD_TITLES, type GovernmentForm } from "./government-forms";
import { WONDER_KINDS, WONDER_NAMES } from "./great-works";
import type { WarState } from "./war-state";
import { COMMERCE_HEADLINE_KINDS, formatCommerceHeadline, isCommerceHeadlineKind } from "./commerce-headlines";
import { FRONTIER_CHRONICLE_KINDS, matchFrontierEvent } from "./frontier-chronicle";
import { describeFaithEvent, FAITH_CHRONICLE_KINDS, FAITH_NOTABLE_EVENTS, isFaithKind } from "./chronicle-faith";
import { RESEARCH_BRANCHES, RESEARCH_BRANCH_NAMES, type ResearchBranch } from "./research";

/** Every headline kind, for exhaustive checks. */
export const CHRONICLE_KINDS = ["eclipse", "relic-captured", "metropolis", "great-wall", "folk-hero", "war-memorial", "rebuilt-city", "victory-parade", "grand-games", "scorched-earth", "mutiny", "partisans", "resistance", "climate", "eternal-rivalry", "coup", "famous-battle", "war-declared", "war-ended", "nation-fell", "nation-risen", "capital-fell", "new-leader", "alliance-formed", "alliance-ended", "exile-began", "exile-ended", "politics", "diplomacy", "revolution", "ultimatum", "puppet", "peace-signed", "unrest", "year-summary", "era-began", "rivalry", "tech-leader", "research-milestone", "research-pact", "royal-marriage", "drought", "bumper-harvest", "epidemic", "breakthrough", "spoils", "gold-rush", "locust-swarm", "earthquake", "eruption", "golden-age", "wonder-begun", "wonder-built", "wonder-lost", "disaster-relief", "comet", "ruler-died", "ruler-slain", "cold-war", "cold-war-ended", "mediation", "personal-union", "ruler-friendship", "ruler-feud", "world-congress", "world-games", "coronation", "jubilee", "coup", "coup-civil-war", "ruler-mishap", "bloc-war", "coalition", "secret-pact-honoured", "secret-pact-leaked", "pretender-sheltered", "pretender-war", "pretender-crowned", "pretender-faded", "hostage-exchange", "envoy-apology", "envoy-scandal", "regime-republic", "regime-crown", "war-remembered", "governorate-founded", "governorate-revolt", "governorate-self-rule", "governorate-crackdown", "governorate-integrated", "governorate-independence", "federation-formed", "federal-presidency", "federal-bailout", "federal-act", "federal-reform", "federal-accession", "federal-mobilization", "federal-unification", "tribute-established", "tribute-ended", "national-unification", "league-founded", "league-dissolved", "trade-war", "order-founded", "order-disbanded", "order-rides", "famine-relief", "federation-secession", "federation-dissolved", "doctrine-shift", "succession", "succession-dispute", "regency", "came-of-age", "ruler-assassinated", "assassination-blamed", "recognition", "abdication", "empire-fragmented", "research-first", "world-war", "world-war-ended", "hegemon", "tech-edge", "espionage", "tech-era", "commander-cautious", "commander-bold", "epitaph", "century", "decade", "prophecy", "meteoric-rise", "great-decline", "nation-anniversary", "world-population", "dynasty-change", "war-remembered", "reform", "revolutionary-wave", "vassals-stir", "divine", "guarantee", ...FRONTIER_CHRONICLE_KINDS, ...COMMERCE_HEADLINE_KINDS, ...FAITH_CHRONICLE_KINDS] as const;

/** Kinds of headline the chronicle can record. */
export type ChronicleEntryKind = (typeof CHRONICLE_KINDS)[number];

/** One headline in the world chronicle. */
export interface ChronicleEntry {
  /** Fast tick at which the change was observed. */
  fastTick: number;
  kind: ChronicleEntryKind;
  text: string;
  /** Nation the headline is mainly about, for focusing the map. */
  nationId?: NationId;
  /** Every nation the headline involves, for per-nation filtering. */
  nationIds: NationId[];
  /** Display names for localized templates; empty for imported event text. */
  names: string[];
}

/** Mutable observer state; kept outside WorldState so simulation signatures are unaffected. */
export interface Chronicle {
  entries: ChronicleEntry[];
  /** Incremented whenever an entry is appended. */
  version: number;
  knownWarIds: Map<string, [NationId, NationId]>;
  activeNationIds: Set<NationId> | null;
  capitalFallCounts: Map<NationId, number>;
  leaderId: NationId | null;
  alliances: Map<string, [NationId, NationId]>;
  exiledNationIds: Set<NationId>;
  seenEventKeys: Set<string>;
  /** In-world year (0-based) of the latest year-end summary. */
  summarizedYear: number;
  /** Nation that has led the land ranking since a given tick, for era detection. */
  leaderStreak: { nationId: NationId; since: number } | null;
  /** Nation whose era was last announced. */
  eraNationId: NationId | null;
  /** Number of wars declared between each unordered nation pair. */
  warCountsByPair: Map<string, number>;
  /** Fast tick at which each nation was first observed active. */
  firstSeenTick: Map<NationId, number>;
  /** Most regions each nation has ever held, for its epitaph. */
  peakLand?: Map<NationId, number>;
  /** Counts of headline kinds since the last century recap. */
  centuryStats?: Record<string, number>;
  /** The most memorable entries ever recorded; they outlive the rolling headline window. */
  highlights?: ChronicleEntry[];
  /** Land of each nation at the last decade mark, to spot meteoric rises and great declines. */
  decadeLand?: Map<NationId, number>;
  /** Population at the first yearly digest and the last growth milestone announced, in percent above it. */
  populationBase?: number;
  populationMilestone?: number;
  /** Counts of headline kinds since the last decade recap. */
  decadeStats?: Record<string, number>;
  /** Land (macro region count) of both sides when each war was first observed. */
  warStartLand: Map<string, [number, number]>;
  /** Start tick and cause of each ongoing war, for naming long wars when they end. */
  warStartInfo?: Map<string, { tick: number; cause?: string; aggressor: NationId }>;
  /** Nation holding the highest national research total once the lead was announced. */
  techLeaderId: NationId | null;
  /** Highest research total already celebrated as a milestone. */
  researchMilestone: number;
  /** Highest world-first level already announced for each research branch. */
  branchRecords: Map<string, number>;
  /** True while a world war has been announced and not yet subsided. */
  worldWarActive: boolean;
  /** Tick the current world war was announced, and the most nations at war at once since. */
  worldWarStartTick?: number;
  worldWarPeak?: number;
  /** True once the blocs of the current world war have been announced. */
  blocsAnnounced: boolean;
  /** Nation whose hegemony was last announced. */
  hegemonId: NationId | null;
  /** Names of the two blocs locked in a cold war, or null. */
  coldWar: [string, string] | null;
  /** Ids of wars whose technological edge was already announced. */
  techEdgeWarIds: Set<string>;
  /** Technological age already announced. */
  techEra: TechEra;
  /** Ids of operations whose commander break-off was already considered. */
  seenBreakOffIds: Set<string>;
  /** Fast tick of each nation's latest commander headline, to keep them rare. */
  commanderHeadlineTicks: Map<NationId, number>;
  /** Fast tick of each nation's latest research pact headline. */
  pactHeadlineTicks: Map<NationId, number>;
}

/** Minimum simultaneous wars and belligerent nations for a world war headline. */
const WORLD_WAR_MIN_WARS = 3;
const WORLD_WAR_MIN_NATIONS = 5;

/** Days a nation must stay the largest before an era is named after it. */
export const ERA_LEAD_DAYS = 365;

/** Wars between the same two nations before they are called rivals. */
export const RIVALRY_MIN_WARS = 2;

/** Total research levels a nation needs before it can be named the technology leader. */
export const TECH_LEAD_MIN_LEVELS = 6;

/** Research total step at which the leading nation gets a milestone headline. */
export const RESEARCH_MILESTONE_STEP = 10;

/** Branch level step at which the first nation to reach it is celebrated as a world first. */
export const BRANCH_FIRST_STEP = 3;

/** Research level lead a warring nation needs over its enemy before its technology is said to tip the war. */
export const TECH_EDGE_MIN_LEAD = 10;

/** English phrases that explain why a war began, keyed by the recorded cause. */
export const WAR_CAUSE_PHRASES: Readonly<Partial<Record<NonNullable<WarState["cause"]>, string>>> = {
  "diplomatic-crisis": "after a diplomatic crisis",
  "defensive-alliance": "to honor a defensive alliance",
  "faction-obligation": "bound by a faction charter",
  "allied-request": "at an ally's request",
  "subject-uprising": "in a subject uprising",
  revanche: "to win back lost land",
  succession: "to press a claim to the throne",
  "colonial-independence": "in a colonial war of independence",
  "trade-dispute": "over tolls and blockades",
  "holy-war": "in a holy war",
};

/** Days a nation must wait between commander headlines. */
export const COMMANDER_HEADLINE_COOLDOWN_DAYS = 180;

/** Days a nation must wait between research pact headlines, so routine pacts do not flood the feed. */
export const PACT_HEADLINE_COOLDOWN_DAYS = 730;

/** Maximum retained headlines. */
export const CHRONICLE_LIMIT = 200;

/**
 * Creates an empty chronicle.
 *
 * @returns A chronicle with no entries and no baseline.
 */
export function createChronicle(): Chronicle {
  return { entries: [], version: 0, knownWarIds: new Map(), activeNationIds: null, capitalFallCounts: new Map(), leaderId: null, alliances: new Map(), exiledNationIds: new Set(), seenEventKeys: new Set(), summarizedYear: 0, leaderStreak: null, eraNationId: null, warCountsByPair: new Map(), firstSeenTick: new Map(), warStartLand: new Map(), techLeaderId: null, researchMilestone: 0, branchRecords: new Map(), worldWarActive: false, blocsAnnounced: false, hegemonId: null, coldWar: null, techEdgeWarIds: new Set(), techEra: "dawn", seenBreakOffIds: new Set(), commanderHeadlineTicks: new Map(), pactHeadlineTicks: new Map() };
}

/** Kinds memorable enough to be kept in the highlight reel. */
export const HIGHLIGHT_KINDS: ReadonlySet<string> = new Set([
  "nation-fell", "nation-risen", "world-war", "hegemon", "century", "revolution", "empire-fragmented", "coup-civil-war", "federation-formed", "national-unification",
  "regime-republic", "regime-crown", "war-remembered", "pretender-crowned", "personal-union", "capital-fell", "meteoric-rise", "great-decline", "nation-anniversary", "world-population",
]);

/** Years a war must last before it earns a remembered name. */
export const WAR_REMEMBERED_YEARS = 2;

/** Most highlights kept. */
export const HIGHLIGHT_LIMIT = 60;

function append(chronicle: Chronicle, fastTick: number, kind: ChronicleEntryKind, text: string, nationIds: NationId[], names: string[] = []): void {
  const stats = chronicle.centuryStats ??= {};
  if (HIGHLIGHT_KINDS.has(kind)) {
    const highlights = chronicle.highlights ??= [];
    highlights.push({ fastTick, kind, text, nationId: nationIds[0], nationIds, names });
    if (highlights.length > HIGHLIGHT_LIMIT) highlights.splice(0, highlights.length - HIGHLIGHT_LIMIT);
  }
  stats[kind] = (stats[kind] ?? 0) + 1;
  const decade = chronicle.decadeStats ??= {};
  decade[kind] = (decade[kind] ?? 0) + 1;
  chronicle.entries.push({ fastTick, kind, text, nationId: nationIds[0], nationIds, names });
  if (chronicle.entries.length > CHRONICLE_LIMIT) chronicle.entries.splice(0, chronicle.entries.length - CHRONICLE_LIMIT);
  chronicle.version += 1;
}

/** Imported kinds whose nation display names are recorded for localization, by name count. */
/** English wording of each federal act. */
const FEDERAL_ACT_TEXT: Readonly<Record<string, string>> = { centralise: "centralise power", devolve: "devolve power to the member states", invest: "invest the federal fund in every member", customs: "found a customs union", court: "found a federal court" };
const NAMED_KIND_ARITY: Partial<Record<ChronicleEntryKind, number>> = { revolution: 2, ultimatum: 2, puppet: 2, "peace-signed": 2, "research-pact": 2, "royal-marriage": 2, drought: 1, "bumper-harvest": 1, epidemic: 1, breakthrough: 1, "gold-rush": 1, "locust-swarm": 1, "golden-age": 1, "wonder-begun": 1, "wonder-built": 1, "wonder-lost": 1, "ruler-died": 1, "personal-union": 2, "world-games": 2, coronation: 2, jubilee: 1, coup: 1, "coup-civil-war": 2, "ruler-mishap": 1, coalition: 1, "secret-pact-honoured": 2, "secret-pact-leaked": 3, "pretender-sheltered": 2, "pretender-war": 2, "pretender-crowned": 2, "pretender-faded": 1, "hostage-exchange": 2, "envoy-apology": 2, "envoy-scandal": 2, mediation: 3, "regime-republic": 1, "regime-crown": 1, "ruler-slain": 1, "doctrine-shift": 1, succession: 1, "succession-dispute": 1, regency: 1, "came-of-age": 1, "ruler-assassinated": 1, "federal-bailout": 2, "federal-accession": 1, "federal-mobilization": 1, "federal-unification": 2, "national-unification": 2, "order-founded": 1, "order-disbanded": 1, "order-rides": 1, "tribute-established": 2, "tribute-ended": 2, "famine-relief": 2, recognition: 3, abdication: 1, "federal-presidency": 1, "assassination-blamed": 2, "empire-fragmented": 2, "disaster-relief": 2, earthquake: 1, eruption: 1, unrest: 1, spoils: 2, espionage: 2, guarantee: 2 };

/** Extracts, for each governorate headline, the names that follow the owning nation. */
const GOVERNORATE_PATTERNS: Partial<Record<ChronicleEntryKind, RegExp>> = {
  "governorate-founded": /: (\w+) governs (\w+), (\d+) newly/,
  "governorate-revolt": /: (\w+) rises against governor (\w+)\./,
  "governorate-self-rule": /: (\w+) wins/,
  "governorate-crackdown": /: (\w+) is appointed to restore order in (\w+)\./,
  "governorate-integrated": /: (\w+) becomes/,
  "governorate-independence": /: (\w+) (?:left as|declared itself)/,
};

const NOTABLE_EVENTS: { pattern: RegExp; kind: ChronicleEntryKind }[] = [
  // Interventions by the sandbox player (see divine-powers.ts).
  { pattern: /^(?:Divine |Meteor strike in |Flood in |Wildfire in |Volcano in |Blessing in |Land sunk in |Land moved in |Nation raised in |City founded in |Settlers arrive in |Alliance decreed|Marriage decreed|Ruler smitten in |Painted (?:drought|rain|blizzard) in )/, kind: "divine" },
  { pattern: /^Climate: /, kind: "climate" },
  { pattern: /^Resistance pledge: /, kind: "resistance" },
  { pattern: /^Partisans: /, kind: "partisans" },
  { pattern: /^Mutiny in /, kind: "mutiny" },
  { pattern: /^Scorched earth: /, kind: "scorched-earth" },
  { pattern: /^Grand Games: /, kind: "grand-games" },
  { pattern: /^Eternal rivalry: /, kind: "eternal-rivalry" },
  { pattern: /^Coup(?: attempt)? in /, kind: "coup" },
  { pattern: /^Battle of /, kind: "famous-battle" },
  { pattern: /^Revolution in /, kind: "revolution" },
  { pattern: /declared independence/, kind: "politics" },
  { pattern: / (election|royal succession) brought to power /, kind: "politics" },
  { pattern: /: domestic unrest /, kind: "unrest" },
  { pattern: /domestic unrest/, kind: "politics" },
  { pattern: /installed a puppet government/, kind: "puppet" },
  { pattern: /signed peace \(/, kind: "peace-signed" },
  { pattern: / issued an ultimatum to /, kind: "ultimatum" },
  { pattern: / signed research\.$/, kind: "research-pact" },
  { pattern: / signed guarantee\.$/, kind: "guarantee" },
  { pattern: /^(?:Constitutional reform|Reform) in /, kind: "reform" },
  { pattern: /^Vassals stir: /, kind: "vassals-stir" },
  { pattern: /^Revolutionary wave: /, kind: "revolutionary-wave" },
  { pattern: /^Dynasty change in /, kind: "dynasty-change" },
  { pattern: /^Prophecy /, kind: "prophecy" },
  { pattern: /^Drought in /, kind: "drought" },
  { pattern: /^Breakthrough in /, kind: "breakthrough" },
  { pattern: /^Gold rush in /, kind: "gold-rush" },
  { pattern: /^Wonder begun in /, kind: "wonder-begun" },
  { pattern: /^Wonder completed in /, kind: "wonder-built" },
  { pattern: /^Ruler died in /, kind: "ruler-died" },
  { pattern: /^Mediation: /, kind: "mediation" },
  { pattern: /^Personal union: /, kind: "personal-union" },
  { pattern: /^Ruler friendship: /, kind: "ruler-friendship" },
  { pattern: /^Ruler feud: /, kind: "ruler-feud" },
  { pattern: /^World congress: /, kind: "world-congress" },
  { pattern: /^World games: /, kind: "world-games" },
  { pattern: /^Coronation: /, kind: "coronation" },
  { pattern: /^Jubilee in /, kind: "jubilee" },
  { pattern: /^Coup in /, kind: "coup" },
  { pattern: /^Coup attempt in /, kind: "coup-civil-war" },
  { pattern: /^Ruler mishap in /, kind: "ruler-mishap" },
  { pattern: /^Coalition: (\d+) nations/, kind: "coalition" },
  { pattern: /^Secret pact revealed: .* honours /, kind: "secret-pact-honoured" },
  { pattern: /^Secret pact revealed: /, kind: "secret-pact-leaked" },
  { pattern: /^Pretender in /, kind: "pretender-sheltered" },
  { pattern: /^Pretender's war: /, kind: "pretender-war" },
  { pattern: /^Pretender crowned in /, kind: "pretender-crowned" },
  { pattern: /^Pretender faded in /, kind: "pretender-faded" },
  { pattern: /^Hostage exchange: /, kind: "hostage-exchange" },
  { pattern: /^Envoy incident: /, kind: "envoy-apology" },
  { pattern: /^Envoy scandal: /, kind: "envoy-scandal" },
  { pattern: /^Regime change in .*republic is proclaimed/, kind: "regime-republic" },
  { pattern: /^Regime change in .*strongman seizes the crown/, kind: "regime-crown" },
  { pattern: /^Governorate founded in /, kind: "governorate-founded" },
  { pattern: /^Governorate revolt in /, kind: "governorate-revolt" },
  { pattern: /^Governorate self-rule in /, kind: "governorate-self-rule" },
  { pattern: /^Governorate crackdown in /, kind: "governorate-crackdown" },
  { pattern: /^Governorate integrated in /, kind: "governorate-integrated" },
  { pattern: /^Governorate independence /, kind: "governorate-independence" },
  { pattern: /^Federation formed: /, kind: "federation-formed" },
  { pattern: /^Federal presidency: /, kind: "federal-presidency" },
  { pattern: /^Federal bailout: /, kind: "federal-bailout" },
  { pattern: /^Federal act: /, kind: "federal-act" },
  { pattern: /^Federal reform: /, kind: "federal-reform" },
  { pattern: /^Federal accession: /, kind: "federal-accession" },
  { pattern: /^Federal mobilization: /, kind: "federal-mobilization" },
  { pattern: /^Federal unification: /, kind: "federal-unification" },
  { pattern: /^Tribute established: /, kind: "tribute-established" },
  { pattern: /^Tribute ended: /, kind: "tribute-ended" },
  { pattern: /^Trade league founded: /, kind: "league-founded" },
  { pattern: /^Trade league dissolved: /, kind: "league-dissolved" },
  { pattern: /^Trade war: /, kind: "trade-war" },
  { pattern: /^National unification: /, kind: "national-unification" },
  { pattern: /^Holy order founded: /, kind: "order-founded" },
  { pattern: /^Holy order disbanded: /, kind: "order-disbanded" },
  { pattern: /^Holy order rides: /, kind: "order-rides" },
  { pattern: /^Famine relief: /, kind: "famine-relief" },
  { pattern: /^Secession from federation: /, kind: "federation-secession" },
  { pattern: /^Federation dissolved: /, kind: "federation-dissolved" },
  { pattern: /^Doctrine shift in /, kind: "doctrine-shift" },
  { pattern: /^Ruler slain in /, kind: "ruler-slain" },
  { pattern: /^Succession dispute in /, kind: "succession-dispute" },
  { pattern: /^Regency in /, kind: "regency" },
  { pattern: /^Ruler assassinated in /, kind: "ruler-assassinated" },
  { pattern: /^Abdication in /, kind: "abdication" },
  { pattern: /^Recognition: /, kind: "recognition" },
  { pattern: /^Assassination blamed: /, kind: "assassination-blamed" },
  { pattern: /^Empire fragments in /, kind: "empire-fragmented" },
  { pattern: /^Coming of age in /, kind: "came-of-age" },
  { pattern: /^(?:Elective s|S)uccession in /, kind: "succession" },
  { pattern: /^Comet in year /, kind: "comet" },
  { pattern: /^Eclipse in year /, kind: "eclipse" },
  { pattern: /^Relic captured: /, kind: "relic-captured" },
  { pattern: /^Metropolis: /, kind: "metropolis" },
  { pattern: /^Great wall: /, kind: "great-wall" },
  { pattern: /^Folk hero: /, kind: "folk-hero" },
  { pattern: /^War memorial: /, kind: "war-memorial" },
  { pattern: /^Rebuilt city: /, kind: "rebuilt-city" },
  { pattern: /^Victory parade: /, kind: "victory-parade" },
  { pattern: /^Disaster relief: /, kind: "disaster-relief" },
  { pattern: /^Wonder abandoned in /, kind: "wonder-lost" },
  { pattern: /^Volcanic eruption in /, kind: "eruption" },
  { pattern: /^Golden age in /, kind: "golden-age" },
  { pattern: /^Locust swarm in /, kind: "locust-swarm" },
  { pattern: /^Earthquake in /, kind: "earthquake" },
  { pattern: / took \d+ districts from .+ in the peace settlement\./, kind: "spoils" },
  { pattern: /^Espionage: .+ stole /, kind: "espionage" },
  { pattern: /^Epidemic in /, kind: "epidemic" },
  { pattern: /^Bumper harvest in /, kind: "bumper-harvest" },
  { pattern: / signed dynastic\.$/, kind: "royal-marriage" },
];

/**
 * Compares the world with the previous observation and appends headlines for wars and nations that changed.
 * The first call only records the baseline.
 *
 * @param world The world to observe.
 * @param chronicle The chronicle to update.
 */
export function observeChronicle(world: WorldState, chronicle: Chronicle): void {
  const tick = world.time.fastTick;
  const name = (id: NationId) => getNationName(world, id, "short");
  const landOf = (id: NationId) => world.nations.find((nation) => nation.id === id)?.macroRegionIds.length ?? 0;
  const active = new Set(world.nations.filter(isNationActive).map((nation) => nation.id));
  const baseline = chronicle.activeNationIds === null;
  const wars = new Map(world.wars.filter((war) => !war.isTest).map((war) => [String(war.id), [war.aggressorId, war.defenderId] as [NationId, NationId]]));

  for (const [id, [aggressor, defender]] of wars) {
    if (chronicle.knownWarIds.has(id)) continue;
    chronicle.warStartLand.set(id, [landOf(aggressor), landOf(defender)]);
    (chronicle.warStartInfo ??= new Map()).set(id, { tick, cause: world.wars.find((war) => String(war.id) === id)?.cause, aggressor });
    // The recorded cause explains why the war began; a player declaration needs no explanation.
    const cause = world.wars.find((war) => String(war.id) === id)?.cause;
    const causePhrase = cause ? WAR_CAUSE_PHRASES[cause] : undefined;
    if (!baseline) append(chronicle, tick, "war-declared", causePhrase ? `${name(aggressor)} went to war against ${name(defender)} ${causePhrase}.` : `${name(aggressor)} went to war against ${name(defender)}.`,
      [aggressor, defender], causePhrase ? [name(aggressor), name(defender), cause!] : [name(aggressor), name(defender)]);
    const pairKey = [aggressor, defender].sort().join("|");
    const wagedWars = (chronicle.warCountsByPair.get(pairKey) ?? 0) + 1;
    chronicle.warCountsByPair.set(pairKey, wagedWars);
    // A repeated pairing becomes a named rivalry.
    if (!baseline && wagedWars >= RIVALRY_MIN_WARS) append(chronicle, tick, "rivalry", `${name(aggressor)} and ${name(defender)} are bitter rivals: war number ${wagedWars} between them.`, [aggressor, defender], [name(aggressor), name(defender), String(wagedWars)]);
  }
  // Many nations fighting at once is announced as a world war; it re-arms once the fighting subsides.
  const belligerents = new Set([...wars.values()].flat());
  if (!baseline && !chronicle.worldWarActive && wars.size >= WORLD_WAR_MIN_WARS && belligerents.size >= WORLD_WAR_MIN_NATIONS) {
    chronicle.worldWarActive = true;
    chronicle.worldWarStartTick = tick;
    chronicle.worldWarPeak = belligerents.size;
    append(chronicle, tick, "world-war", `A world war has erupted: ${belligerents.size} nations are now at war.`, [...belligerents], [String(belligerents.size)]);
  } else if (chronicle.worldWarActive && belligerents.size <= 2) {
    chronicle.worldWarActive = false;
    chronicle.blocsAnnounced = false;
    const years = Math.max(0, Math.floor(fastTicksToDays(tick - (chronicle.worldWarStartTick ?? tick)) / DAYS_PER_YEAR));
    append(chronicle, tick, "world-war-ended", `The world war ended after ${years} years; at its height ${chronicle.worldWarPeak ?? belligerents.size} nations were at war.`, [], [String(years), String(chronicle.worldWarPeak ?? belligerents.size)]);
  } else if (chronicle.worldWarActive) chronicle.worldWarPeak = Math.max(chronicle.worldWarPeak ?? 0, belligerents.size);
  // Once the fighting has settled into two camps, the blocs are named.
  if (!baseline && chronicle.worldWarActive && !chronicle.blocsAnnounced) {
    const blocs = getWarBlocs(world);
    if (blocs) {
      chronicle.blocsAnnounced = true;
      const [first, second] = blocs.blocs;
      append(chronicle, tick, "bloc-war", `The blocs of ${name(first.leaderId)} (${first.memberIds.length} nations) and ${name(second.leaderId)} (${second.memberIds.length} nations) are locked in war.`,
        [first.leaderId, second.leaderId], [name(first.leaderId), name(second.leaderId), String(first.memberIds.length), String(second.memberIds.length)]);
    }
  }
  // A commander's temperament is named when it ends an offensive by breaking off.
  for (const operation of world.offensiveOperations.history) {
    if (!operation.breakOffTemperament || chronicle.seenBreakOffIds.has(operation.id)) continue;
    chronicle.seenBreakOffIds.add(operation.id);
    const last = chronicle.commanderHeadlineTicks.get(operation.nationId);
    if (baseline || (last !== undefined && fastTicksToDays(tick - last) < COMMANDER_HEADLINE_COOLDOWN_DAYS)) continue;
    chronicle.commanderHeadlineTicks.set(operation.nationId, tick);
    if (operation.breakOffTemperament === "deliberate") append(chronicle, tick, "commander-cautious", `${name(operation.nationId)}'s cautious commander broke off the offensive to spare the army.`, [operation.nationId], [name(operation.nationId)]);
    else append(chronicle, tick, "commander-bold", `${name(operation.nationId)}'s bold commander pressed the offensive until the army was spent.`, [operation.nationId], [name(operation.nationId)]);
  }
  for (const [id, [aggressor, defender]] of chronicle.knownWarIds) {
    if (!wars.has(id)) {
      // The side whose land grew the most over the war is named as the gainer.
      const start = chronicle.warStartLand.get(id);
      const gainA = start ? landOf(aggressor) - start[0] : 0, gainB = start ? landOf(defender) - start[1] : 0;
      const gainerIsA = gainA >= gainB;
      const gain = gainerIsA ? gainA : gainB;
      if (gain > 0) {
        const gainer = gainerIsA ? aggressor : defender;
        append(chronicle, tick, "war-ended", `The war between ${name(aggressor)} and ${name(defender)} has ended; ${name(gainer)} gained ${gain} ${gain === 1 ? "region" : "regions"}.`, [aggressor, defender], [name(aggressor), name(defender), name(gainer), String(gain)]);
      } else append(chronicle, tick, "war-ended", `The war between ${name(aggressor)} and ${name(defender)} has ended.`, [aggressor, defender], [name(aggressor), name(defender)]);
      const info = chronicle.warStartInfo?.get(id);
      const years = info ? Math.floor(fastTicksToDays(tick - info.tick) / DAYS_PER_YEAR) : 0;
      if (info && years >= WAR_REMEMBERED_YEARS) {
        const warName = getWarName(`${id}@${info.tick}`, info.aggressor, info.cause);
        append(chronicle, tick, "war-remembered", `The ${warName.adjective} ${warName.noun} War between ${name(aggressor)} and ${name(defender)} ended after ${years} years.`, [aggressor, defender],
          [name(aggressor), name(defender), String(years), warName.adjective, warName.noun]);
      }
      chronicle.warStartInfo?.delete(id);
      chronicle.warStartLand.delete(id);
    }
  }
  if (chronicle.activeNationIds) {
    for (const id of chronicle.activeNationIds) if (!active.has(id)) {
      const years = Math.floor(fastTicksToDays(tick - (chronicle.firstSeenTick.get(id) ?? tick)) / DAYS_PER_YEAR);
      const record = world.nations.find((nation) => nation.id === id);
      if (!baseline) recordRuin(world, id);
      append(chronicle, tick, "epitaph", `Epitaph of ${name(id)}: ${years} years, at most ${chronicle.peakLand?.get(id) ?? 0} regions, ${record?.rulerCount ?? 1} rulers, the last was ${record?.ruler?.name ?? "unknown"}.`, [id],
        [name(id), String(years), String(chronicle.peakLand?.get(id) ?? 0), String(record?.rulerCount ?? 1), record?.ruler?.name ?? "unknown"]);
      append(chronicle, tick, "nation-fell", years >= 1 ? `${name(id)} has vanished from the map after ${years} years.` : `${name(id)} has vanished from the map.`, [id], years >= 1 ? [name(id), String(years)] : [name(id)]);
    }
    for (const id of active) if (!chronicle.activeNationIds.has(id)) append(chronicle, tick, "nation-risen", `A new nation, ${name(id)}, has arisen.`, [id], [name(id)]);
  }
  const fallCounts = new Map(world.nations.map((nation) => [nation.id, nation.capitalFallCount ?? 0] as const));
  if (!baseline) {
    for (const [id, count] of fallCounts) {
      if (active.has(id) && count > (chronicle.capitalFallCounts.get(id) ?? count)) append(chronicle, tick, "capital-fell", `The capital of ${name(id)} has fallen.`, [id], [name(id)]);
    }
  }
  chronicle.capitalFallCounts = fallCounts;
  const leader = world.nations.filter(isNationActive).reduce<(typeof world.nations)[number] | null>((best, nation) => !best || nation.macroRegionIds.length > best.macroRegionIds.length ? nation : best, null);
  const leaderId = leader?.id ?? null;
  // Only a strict overtaking counts; ties keep the incumbent.
  const incumbent = world.nations.find((nation) => nation.id === chronicle.leaderId);
  const overtaken = leader && incumbent && isNationActive(incumbent) && leader.macroRegionIds.length > incumbent.macroRegionIds.length;
  if (!baseline && leader && (overtaken || (chronicle.leaderId && !incumbent?.macroRegionIds.length))) {
    append(chronicle, tick, "new-leader", `${name(leader.id)} is now the largest nation.`, [leader.id], [name(leader.id)]);
    chronicle.leaderId = leaderId;
  } else if (!chronicle.leaderId || (incumbent && !overtaken && !isNationActive(incumbent))) chronicle.leaderId = leaderId;
  // A nation that stays the largest for a full year gives its name to an era.
  if (leaderId && chronicle.leaderStreak?.nationId !== leaderId) chronicle.leaderStreak = { nationId: leaderId, since: tick };
  const streak = chronicle.leaderStreak;
  if (streak && tick - streak.since >= ERA_LEAD_DAYS && chronicle.eraNationId !== streak.nationId) {
    if (!baseline) append(chronicle, tick, "era-began", `The Age of ${name(streak.nationId)} has begun.`, [streak.nationId], [name(streak.nationId)]);
    chronicle.eraNationId = streak.nationId;
  }
  observeTechLeader(world, chronicle, baseline, name);
  const hegemon = findHegemon(world.nations.filter(isNationActive));
  if (hegemon !== chronicle.hegemonId) {
    chronicle.hegemonId = hegemon;
    if (hegemon && !baseline) append(chronicle, tick, "hegemon", `${name(hegemon)} has grown into a hegemon; the lesser powers eye it warily.`, [hegemon], [name(hegemon)]);
  }
  observeColdWar(world, chronicle, baseline);
  observeBranchFirsts(world, chronicle, baseline, name);
  const era = getWorldTechEra(world);
  if (TECH_ERAS.indexOf(era) > TECH_ERAS.indexOf(chronicle.techEra)) {
    chronicle.techEra = era;
    if (!baseline) append(chronicle, world.time.fastTick, "tech-era", `The world enters the ${era} age of technology.`, [], [era]);
  }
  const alliances = new Map<string, [NationId, NationId]>();
  for (const [key, relation] of world.diplomacy?.relations ?? []) {
    if (relation.treaties.some((treaty) => treaty.type === "alliance" && treaty.expiresAtSlowTick > world.time.slowTick)) alliances.set(key, [relation.nationAId, relation.nationBId]);
  }
  if (!baseline) {
    for (const [key, [a, b]] of alliances) if (!chronicle.alliances.has(key)) append(chronicle, tick, "alliance-formed", `${name(a)} and ${name(b)} formed an alliance.`, [a, b], [name(a), name(b)]);
    for (const [key, [a, b]] of chronicle.alliances) if (!alliances.has(key)) append(chronicle, tick, "alliance-ended", `The alliance between ${name(a)} and ${name(b)} has ended.`, [a, b], [name(a), name(b)]);
  }
  chronicle.alliances = alliances;
  const exiled = new Set<NationId>();
  for (const [id, record] of world.exileGovernments?.byNationId ?? []) if (record.status === "exiled") exiled.add(id);
  if (!baseline) {
    for (const id of exiled) if (!chronicle.exiledNationIds.has(id)) append(chronicle, tick, "exile-began", `The government of ${name(id)} has fled into exile.`, [id], [name(id)]);
    for (const id of chronicle.exiledNationIds) if (!exiled.has(id)) append(chronicle, tick, "exile-ended", `The exiled government of ${name(id)} is no more.`, [id], [name(id)]);
  }
  chronicle.exiledNationIds = exiled;
  const recentKeys = new Set<string>();
  for (const event of world.events ?? []) {
    const key = `${event.tick}|${event.message}`;
    recentKeys.add(key);
    if (chronicle.seenEventKeys.has(key) || baseline) continue;
    const frontier = matchFrontierEvent(event.message, event.nationIds as NationId[], name);
    if (frontier) { append(chronicle, event.tick, frontier.kind, frontier.text, event.nationIds as NationId[], frontier.names); continue; }
    // Commerce events carry their headline kind and display names directly.
    if (event.headline && isCommerceHeadlineKind(event.headline.kind)) {
      append(chronicle, event.tick, event.headline.kind, formatCommerceHeadline(event.headline.kind, event.headline.names), event.nationIds as NationId[], event.headline.names);
      continue;
    }
    const notable = [...NOTABLE_EVENTS, ...FAITH_NOTABLE_EVENTS].find(({ pattern }) => pattern.test(event.message));
    if (notable) {
      const ids = event.nationIds as NationId[];
      // Revolutions name the parent and the new nation so they can be localized.
      const names = NAMED_KIND_ARITY[notable.kind] && ids.length >= NAMED_KIND_ARITY[notable.kind]! ? ids.slice(0, NAMED_KIND_ARITY[notable.kind]).map(name) : [];
      // Wonder headlines also record the wonder key so it can be localized.
      const wonder = notable.kind === "wonder-begun" || notable.kind === "wonder-built" || notable.kind === "wonder-lost" ? WONDER_KINDS.find((kind) => event.message.includes(WONDER_NAMES[kind])) : undefined;
      if (wonder && names.length === 1) names.push(wonder);
      // Ruler headlines record the ruler's name (and epithet and reign) after the nation.
      if (names.length === 1 && (notable.kind === "ruler-died" || notable.kind === "ruler-slain" || notable.kind === "ruler-assassinated" || notable.kind === "abdication" || notable.kind === "doctrine-shift" || notable.kind === "succession" || notable.kind === "succession-dispute")) {
        const parts = /: (\w+)(?: the (\w+) after (\d+) years)?/.exec(event.message);
        const holder = world.nations.find((nation) => nation.id === ids[0]);
        if (parts) names.push(parts[1]!, ...(parts[2] ? [parts[2].toLowerCase(), parts[3]!] : []), ...(holder ? [getGovernmentForm(world, holder)] : []));
      }
      if (names.length === 1 && notable.kind === "doctrine-shift") {
        const doctrine = /the (\w+) path/.exec(event.message);
        if (doctrine) names.push(doctrine[1]!);
      }
      // Regency headlines name the nation, the child ruler and the regent.
      if (names.length === 1 && (notable.kind === "regency" || notable.kind === "came-of-age")) {
        const m = /: (?:child ruler )?(\w+) (?:reigns under|takes the reins from) regent (\w+)\.?$/.exec(event.message);
        if (m) names.push(m[1]!, m[2]!);
      }
      // Federation headlines name the federation (and the seceding nation) so they can be localized.
      if (notable.kind === "federation-formed") { const m = /formed: (.+) unites (\d+) nations/.exec(event.message); if (m) names.push(m[1]!, m[2]!); }
      if (notable.kind === "federal-presidency") { const m = /chair of (.+)\.$/.exec(event.message); if (m) names.push(m[1]!); }
      if (notable.kind === "federal-act") { const m = /act: (.+) passes (\w+) by (\d+) votes to (\d+)/.exec(event.message); if (m) names.push(m[1]!, m[2]!, m[3]!, m[4]!); }
      if (notable.kind === "federal-reform") { const m = /reform: (.+) is now a (\w+) of/.exec(event.message); if (m) names.push(m[1]!, m[2]!); }
      if (notable.kind === "league-founded") { const m = /founded: (.+) links (\d+) trading/.exec(event.message); if (m) names.push(m[1]!, m[2]!); }
      if (notable.kind === "trade-war") { const m = /war: (.+) undercuts (.+)\.$/.exec(event.message); if (m) names.push(m[1]!, m[2]!); }
      if (notable.kind === "league-dissolved") { const m = /dissolved: (.+) no longer/.exec(event.message); if (m) names.push(m[1]!); }
      if (notable.kind.startsWith("order-")) { const m = /(Order of [^.:]+?)(?: is dissolved| funds|\.$)/.exec(event.message); if (m) names.push(m[1]!.replace(/^Order of /, "")); }
      if (notable.kind === "federal-mobilization") { const m = /mobilization: (.+) funds/.exec(event.message); if (m) names.push(m[1]!); }
      if (notable.kind === "federal-accession") { const m = /accedes to (.+)\.$/.exec(event.message); if (m) names.push(m[1]!); }
      if (notable.kind === "federation-dissolved") { const m = /dissolved: (.+) no longer/.exec(event.message); if (m) names.push(m[1]!); }
      if (notable.kind === "federation-secession") { const m = /breaks away from (.+)\.$/.exec(event.message); if (m && ids[0]) names.push(name(ids[0]), m[1]!); }
      // Governorate headlines name the owner and the governorate (and its governor) so they can be localized.
      if (notable.kind.startsWith("governorate-") && ids[0]) {
        const m = GOVERNORATE_PATTERNS[notable.kind]?.exec(event.message);
        if (m) names.push(name(ids[0]), ...m.slice(1));
        if (m && notable.kind === "governorate-independence" && ids[1]) names.push(name(ids[1]));
      }
      // Rapport headlines name both rulers and both nations.
      if ((notable.kind === "ruler-friendship" || notable.kind === "ruler-feud") && ids.length >= 2) {
        const m = /: (\w+) of .+ and (\w+) of /.exec(event.message);
        if (m) names.push(m[1]!, name(ids[0]!), m[2]!, name(ids[1]!));
      }
      // A congress is named after its host and records how it ended.
      if (notable.kind === "world-congress") { const m = /Congress of (.+) ends in (\w+) among (\d+)/.exec(event.message); if (m) names.push(m[1]!, m[2]!, m[3]!); }
      // A comet belongs to no nation; its year is the only name.
      if (notable.kind === "comet") names.push(/year (\d+)/.exec(event.message)![1]!);
      // Faith, culture and great-person events parse their own names.
      const faithText = isFaithKind(notable.kind) ? describeFaithEvent(notable.kind, event.message, ids.map(name)) : undefined;
      if (faithText) names.push(...faithText.names);
      // Treaty events carry raw nation ids, so the English text is rebuilt from display names.
      const baseText = names.length === 2 && notable.kind === "research-pact" ? `${names[0]} and ${names[1]} signed a research pact.`
        : names.length === 2 && notable.kind === "disaster-relief" ? `${names[0]} sent relief to ${names[1]} after a disaster.`
        : names.length === 2 && notable.kind === "guarantee" ? `${names[0]} and ${names[1]} pledged to defend each other's independence.`
        : names.length === 2 && notable.kind === "espionage" ? `${names[0]}'s spies stole designs from ${names[1]}.`
        : notable.kind === "ruler-died" && names.length >= 4 ? `${names[4] ? HEAD_TITLES[names[4] as GovernmentForm] + " " : ""}${names[1]} the ${event.message.match(/the (\w+) after/)![1]} of ${names[0]} died after ${names[3]} years in office.`
        : notable.kind === "mediation" && names.length === 3 ? `${names[0]} brokered talks between ${names[1]} and ${names[2]}.`
        : notable.kind === "personal-union" && names.length === 2 ? `The crown of ${names[1]} has passed to the house of ${names[0]}: the two realms are joined in a personal union.`
        : (notable.kind === "ruler-friendship" || notable.kind === "ruler-feud") && names.length === 4 ? (notable.kind === "ruler-friendship" ? `${names[0]} of ${names[1]} and ${names[2]} of ${names[3]} have struck up a warm friendship.` : `${names[0]} of ${names[1]} and ${names[2]} of ${names[3]} have fallen into a bitter feud.`)
        : notable.kind === "envoy-apology" && names.length === 2 ? `${names[0]} apologised for an envoy's blunder at the court of ${names[1]}.`
        : notable.kind === "envoy-scandal" && names.length === 2 ? `The envoy of ${names[0]} was expelled from the court of ${names[1]}.`
        : notable.kind === "pretender-sheltered" && names.length === 2 ? `A pretender to the throne of ${names[0]} found shelter at the court of ${names[1]}.`
        : notable.kind === "pretender-war" && names.length === 2 ? `${names[0]} went to war to put its pretender on the throne of ${names[1]}.`
        : notable.kind === "pretender-crowned" && names.length === 2 ? `The pretender took the throne of ${names[0]} with the backing of ${names[1]}.`
        : notable.kind === "pretender-faded" && names.length === 1 ? `The pretender to the throne of ${names[0]} came to nothing.`
        : notable.kind === "secret-pact-honoured" && names.length === 2 ? `${names[0]} honoured a secret pact with ${names[1]} and entered the war.`
        : notable.kind === "secret-pact-leaked" && names.length === 3 ? `A secret pact between ${names[0]} and ${names[1]} against ${names[2]} was exposed.`
        : notable.kind === "coalition" && names.length === 1 ? `The nations closed ranks against the overwhelming power of ${names[0]}.`
        : notable.kind === "ruler-mishap" && names.length === 1 ? `The ruler of ${names[0]} died in an accident.`
        : notable.kind === "hostage-exchange" && names.length === 2 ? `${names[0]} and ${names[1]} exchanged noble hostages to seal the peace.`
        : notable.kind === "coup-civil-war" && names.length === 2 ? `A coup attempt split the army of ${names[0]}; civil war began as ${names[1]} broke away.`
        : notable.kind === "coup" && names.length === 1 ? `A general seized power in ${names[0]} in a military coup.`
        : notable.kind === "jubilee" && names.length === 1 ? `${names[0]} celebrated its ruler's 20-year jubilee.`
        : notable.kind === "coronation" && names.length === 2 ? `Envoys of ${names[0]} attended the crowning in ${names[1]}.`
        : notable.kind === "world-games" && names.length === 2 ? `${names[0]} won the Games hosted by ${names[1]}.`
        : notable.kind === "world-congress" && names.length === 3 ? `The Congress of ${names[0]} ended in ${names[1]} among ${names[2]} great powers.`
        : notable.kind === "regime-republic" && names.length === 1 ? `The monarchy of ${names[0]} has fallen and a republic is proclaimed.`
        : notable.kind === "regime-crown" && names.length === 1 ? `A strongman has seized the crown of ${names[0]}, ending the republic.`
        : notable.kind === "governorate-founded" && names.length === 4 ? `${names[0]} placed ${names[3]} annexed districts under Governor ${names[1]} as the Governorate of ${names[2]}.`
        : notable.kind === "governorate-revolt" && names.length === 3 ? `The Governorate of ${names[1]} rose in revolt against Governor ${names[2]} of ${names[0]}.`
        : notable.kind === "governorate-self-rule" && names.length === 2 ? `${names[0]} granted the Governorate of ${names[1]} wider self-rule.`
        : notable.kind === "governorate-crackdown" && names.length === 3 ? `${names[0]} sent Governor ${names[1]} to restore order in the Governorate of ${names[2]}.`
        : notable.kind === "governorate-independence" && names.length === 3 ? `The Governorate of ${names[1]} broke away from ${names[0]} as the new nation of ${names[2]}.`
        : notable.kind === "governorate-integrated" && names.length === 2 ? `The Governorate of ${names[1]} has been integrated into ${names[0]}.`
        : notable.kind === "federation-formed" && names.length === 2 ? `${names[0]} has been formed: ${names[1]} nations unite in a federation.`
        : notable.kind === "federation-secession" && names.length === 2 ? `${names[0]} broke away from ${names[1]}.`
        : notable.kind === "federation-dissolved" && names.length === 1 ? `${names[0]} has dissolved.`
        : notable.kind === "doctrine-shift" && names.length === 2 ? `${names[0]} turns toward the ${names[1]} path under its new ruler.`
        : notable.kind === "famine-relief" && names.length === 2 ? `${names[0]} sent grain to the starving ${names[1]}.`
        : notable.kind === "federal-bailout" && names.length === 2 ? `${names[0]} bailed out the restless ${names[1]} with federal funds.`
        : notable.kind === "federal-act" && names.length === 4 ? `${names[0]} passed a federal act to ${FEDERAL_ACT_TEXT[names[1]!] ?? names[1]} (${names[2]}-${names[3]}).`
        : notable.kind === "federal-mobilization" && names.length === 2 ? `The ${names[1]} funded the war effort of ${names[0]}.`
        : notable.kind === "federal-unification" && names.length === 2 ? `${names[0]} absorbed ${names[1]}: the federation became a single state.`
        : notable.kind === "league-founded" && names.length === 2 ? `${names[0]} was founded: ${names[1]} trading nations share a customs-free league.`
        : notable.kind === "national-unification" && names.length === 2 ? `${names[0]} and ${names[1]} united as one people under ${names[0]}.`
        : notable.kind === "trade-war" && names.length === 2 ? `${names[0]} undercut ${names[1]} in a trade war.`
        : notable.kind === "league-dissolved" && names.length === 1 ? `${names[0]} has dissolved.`
        : notable.kind === "order-founded" && names.length === 2 ? `${names[0]} raised the Order of ${names[1]}, a holy order sworn to its faith.`
        : notable.kind === "order-disbanded" && names.length === 2 ? `The Order of ${names[1]} was dissolved in ${names[0]}.`
        : notable.kind === "order-rides" && names.length === 2 ? `The Order of ${names[1]} rides to war for ${names[0]}.`
        : notable.kind === "tribute-established" && names.length === 2 ? `${names[0]} became a tributary of ${names[1]}, paying tribute for protection.`
        : notable.kind === "tribute-ended" && names.length === 2 ? `${names[0]} threw off the tribute owed to ${names[1]}.`
        : notable.kind === "federal-reform" && names.length === 2 ? `${names[0]} is now a ${names[1]}.`
        : notable.kind === "federal-accession" && names.length === 2 ? `${names[0]} acceded to the ${names[1]}.`
        : notable.kind === "federal-presidency" && names.length === 2 ? `${names[0]} takes the chair of the ${names[1]}.`
        : notable.kind === "recognition" && names.length === 3 ? `${names[0]} recognizes the breakaway ${names[1]}, defying ${names[2]}.`
        : notable.kind === "abdication" && names.length >= 2 ? `${names[1]} of ${names[0]} abdicated amid unrest.`
        : notable.kind === "ruler-assassinated" && names.length >= 2 ? `${names[2] ? HEAD_TITLES[names[2] as GovernmentForm] + " " : ""}${names[1]} of ${names[0]} was assassinated.`
        : notable.kind === "assassination-blamed" && names.length === 2 ? `${names[0]} accuses ${names[1]} of murdering its ruler.`
        : notable.kind === "ruler-slain" && names.length === 2 ? `${names[2] ? HEAD_TITLES[names[2] as GovernmentForm] + " " : ""}${names[1]} of ${names[0]} was killed as the capital fell.`
        : notable.kind === "succession" && names.length >= 2 ? `${names[1]} has become ${names[2] ? HEAD_TITLES[names[2] as GovernmentForm] : "ruler"} of ${names[0]}.`
        : notable.kind === "empire-fragmented" && names.length === 2 ? `The empire of ${names[0]} fragments as ${names[1]} breaks away.`
        : notable.kind === "regency" && names.length === 3 ? `Child ruler ${names[1]} of ${names[0]} reigns under regent ${names[2]}.`
        : notable.kind === "came-of-age" && names.length === 3 ? `${names[1]} of ${names[0]} comes of age and takes the reins from regent ${names[2]}.`
        : notable.kind === "succession-dispute" && names.length >= 2 ? `${names[1]} took power in ${names[0]} amid a disputed succession.`
        : wonder && names.length === 2 ? (notable.kind === "wonder-begun" ? `${names[0]} began raising the ${WONDER_NAMES[wonder]}.` : notable.kind === "wonder-lost" ? `Work on the ${WONDER_NAMES[wonder]} of ${names[0]} was abandoned after the capital fell.` : `${names[0]} completed the ${WONDER_NAMES[wonder]}.`)
        : names.length === 2 && notable.kind === "royal-marriage" ? `The royal houses of ${names[0]} and ${names[1]} are joined in marriage.` : event.message;
      const text = faithText?.text ?? baseText;
      if (notable.kind === "research-pact" && ids.length >= 2) {
        const recent = ids.slice(0, 2).some((id) => { const last = chronicle.pactHeadlineTicks.get(id); return last !== undefined && fastTicksToDays(event.tick - last) < PACT_HEADLINE_COOLDOWN_DAYS; });
        if (recent) continue;
        for (const id of ids.slice(0, 2)) chronicle.pactHeadlineTicks.set(id, event.tick);
      }
      append(chronicle, event.tick, notable.kind, text, ids, names);
    }
  }
  // Keep only keys still present in the rolling log so memory stays bounded.
  chronicle.seenEventKeys = recentKeys;
  // A yearly digest gives idle watching a steady rhythm.
  const year = Math.floor(fastTicksToDays(tick) / DAYS_PER_YEAR);
  if (baseline) chronicle.summarizedYear = year;
  else if (year > chronicle.summarizedYear) {
    chronicle.summarizedYear = year;
    const top = getLandRanking(world, 1)[0];
    if (top && year > 0 && year % 100 === 0) {
      const stats = chronicle.centuryStats ?? {};
      append(chronicle, tick, "century", `Century recap, year ${year}: ${stats["war-declared"] ?? 0} wars, ${stats["capital-fell"] ?? 0} fallen capitals, ${stats["nation-fell"] ?? 0} nations vanished, ${stats["nation-risen"] ?? 0} arose, and ${top.name} stands largest.`,
        [top.nationId], [String(year), String(stats["war-declared"] ?? 0), String(stats["capital-fell"] ?? 0), String(stats["nation-fell"] ?? 0), String(stats["nation-risen"] ?? 0), top.name]);
      chronicle.centuryStats = {};
    }
    if (top && year > 0 && year % 10 === 0 && year % 100 !== 0) {
      const stats = chronicle.decadeStats ?? {};
      append(chronicle, tick, "decade", `Decade recap, year ${year}: ${stats["war-declared"] ?? 0} wars, ${stats["capital-fell"] ?? 0} fallen capitals, ${stats["nation-fell"] ?? 0} nations vanished, ${stats["nation-risen"] ?? 0} arose, and ${top.name} stands largest.`,
        [top.nationId], [String(year), String(stats["war-declared"] ?? 0), String(stats["capital-fell"] ?? 0), String(stats["nation-fell"] ?? 0), String(stats["nation-risen"] ?? 0), top.name]);
    }
    if (year > 0 && year % 10 === 0) chronicle.decadeStats = {};
    // Decade-long swings, anniversaries and population growth give the digest more to say.
    if (year > 0 && year % 10 === 0) {
      const before = chronicle.decadeLand;
      for (const id of active) {
        const prev = before?.get(id), now = landOf(id);
        if (prev === undefined) continue;
        if (now >= prev * 2 && now >= 8) append(chronicle, tick, "meteoric-rise", `Meteoric rise: ${name(id)} has doubled its land in a decade, from ${prev} to ${now} regions.`, [id], [name(id), String(prev), String(now)]);
        else if (now * 2 <= prev && prev >= 8) append(chronicle, tick, "great-decline", `Great decline: ${name(id)} has lost half its land in a decade, from ${prev} to ${now} regions.`, [id], [name(id), String(prev), String(now)]);
      }
      chronicle.decadeLand = new Map([...active].map((id) => [id, landOf(id)] as const));
    }
    for (const id of active) {
      const founded = chronicle.firstSeenTick.get(id) ?? tick;
      const age = Math.floor(fastTicksToDays(tick - founded) / DAYS_PER_YEAR);
      if (age > 0 && age % 50 === 0 ) append(chronicle, tick, "nation-anniversary", `Anniversary: ${name(id)} marks ${age} years since its founding.`, [id], [name(id), String(age)]);
    }
    const people = [...(world.regionalPopulations?.values() ?? [])].reduce((sum, region) => sum + region.size, 0);
    if (people > 0) {
      chronicle.populationBase ??= people;
      const growth = Math.floor((people / chronicle.populationBase - 1) * 100 / 50) * 50;
      if (growth > (chronicle.populationMilestone ?? 0)) {
        chronicle.populationMilestone = growth;
        append(chronicle, tick, "world-population", `The world's population has grown ${growth}% beyond its early days.`, [], [String(growth)]);
      }
    }
    if (top) append(chronicle, tick, "year-summary", `Year ${year} ended: ${active.size} nations, ${wars.size} wars, largest is ${top.name} (${Math.round(top.share * 100)}%).`, [top.nationId], [String(year), String(active.size), String(wars.size), top.name, String(Math.round(top.share * 100))]);
  }
  const peaks = chronicle.peakLand ??= new Map();
  for (const id of active) peaks.set(id, Math.max(peaks.get(id) ?? 0, landOf(id)));
  for (const id of active) if (!chronicle.firstSeenTick.has(id)) chronicle.firstSeenTick.set(id, tick);
  observeTechEdges(world, chronicle, baseline, name, wars);
  chronicle.knownWarIds = wars;
  chronicle.activeNationIds = active;
}

/**
 * Announces, once per war, when one side leads the other by enough research levels to tip the war.
 *
 * @param world World to read.
 * @param chronicle Chronicle to update.
 * @param baseline True on the first observation, which only records existing wars.
 * @param name Resolves a nation id to its display name.
 * @param wars Ongoing wars keyed by id with their two sides.
 */
function observeTechEdges(world: WorldState, chronicle: Chronicle, baseline: boolean, name: (id: NationId) => string, wars: Map<string, [NationId, NationId]>): void {
  for (const id of chronicle.techEdgeWarIds) if (!wars.has(id)) chronicle.techEdgeWarIds.delete(id);
  const total = (nationId: NationId) => Object.values(world.research?.byNationId.get(nationId)?.levels ?? {}).reduce((sum, level) => sum + level, 0);
  for (const [id, [a, b]] of wars) {
    if (chronicle.techEdgeWarIds.has(id)) continue;
    const lead = total(a) - total(b);
    if (Math.abs(lead) < TECH_EDGE_MIN_LEAD) continue;
    chronicle.techEdgeWarIds.add(id);
    if (baseline) continue;
    const [winner, loser] = lead > 0 ? [a, b] : [b, a];
    append(chronicle, world.time.fastTick, "tech-edge", `${name(winner)}'s superior technology gives it the edge over ${name(loser)}.`, [winner, loser], [name(winner), name(loser)]);
  }
}

/**
 * Announces the first nation in the world to reach each third level of a research branch.
 *
 * @param world World to read.
 * @param chronicle Chronicle to update.
 * @param baseline True on the first observation, which only records existing records.
 * @param name Resolves a nation id to its display name.
 */
/** Average opinion between two blocs at or below which a cold war is declared, and at or above which it ends. */
export const COLD_WAR_OPINION = -15;
export const COLD_WAR_END_OPINION = 10;

/**
 * Announces a cold war between the two largest factions when their members dislike each other, and its end when they thaw.
 *
 * @param world World to read.
 * @param chronicle Chronicle to update.
 * @param baseline True on the first observation.
 */
function observeColdWar(world: WorldState, chronicle: Chronicle, baseline: boolean): void {
  if (!world.factions || world.time.slowTick % 36 !== 0) return;
  const blocs = world.factions.factions.filter((faction) => faction.memberIds.length >= 2).sort((a, b) => b.memberIds.length - a.memberIds.length || a.id.localeCompare(b.id)).slice(0, 2);
  if (blocs.length < 2) return;
  let total = 0, pairs = 0;
  for (const a of blocs[0]!.memberIds) for (const b of blocs[1]!.memberIds) {
    const relation = world.diplomacy?.relations.get(relationKey(a, b));
    if (relation) { total += relation.opinion; pairs++; }
  }
  if (!pairs) return;
  const average = total / pairs;
  const names: [string, string] = [blocs[0]!.name, blocs[1]!.name];
  if (!chronicle.coldWar && average <= COLD_WAR_OPINION) {
    chronicle.coldWar = names;
    if (!baseline) append(chronicle, world.time.fastTick, "cold-war", `A cold war grips the world: ${names[0]} and ${names[1]} regard each other with deep hostility.`, [...blocs[0]!.memberIds, ...blocs[1]!.memberIds], names);
  } else if (chronicle.coldWar && average >= COLD_WAR_END_OPINION) {
    const ended = chronicle.coldWar;
    chronicle.coldWar = null;
    if (!baseline) append(chronicle, world.time.fastTick, "cold-war-ended", `The cold war between ${ended[0]} and ${ended[1]} has thawed.`, [...blocs[0]!.memberIds, ...blocs[1]!.memberIds], ended);
  }
}

function observeBranchFirsts(world: WorldState, chronicle: Chronicle, baseline: boolean, name: (id: NationId) => string): void {
  const best = new Map<ResearchBranch, { level: number; nationId: NationId }>();
  for (const nation of world.nations) {
    if (!isNationActive(nation)) continue;
    const root = world.research?.byNationId.get(nation.id);
    if (!root) continue;
    for (const program of [root, ...Object.values(root.programs ?? {})]) {
      for (const branch of RESEARCH_BRANCHES) {
        const level = program.levels[branch] ?? 0;
        if (level > (best.get(branch)?.level ?? 0)) best.set(branch, { level, nationId: nation.id });
      }
    }
  }
  for (const branch of RESEARCH_BRANCHES) {
    const record = best.get(branch);
    if (!record) continue;
    const step = Math.floor(record.level / BRANCH_FIRST_STEP) * BRANCH_FIRST_STEP;
    if (step < BRANCH_FIRST_STEP || step <= (chronicle.branchRecords.get(branch) ?? 0)) continue;
    chronicle.branchRecords.set(branch, step);
    if (baseline) continue;
    append(chronicle, world.time.fastTick, "research-first",
      `${name(record.nationId)} is the first in the world to reach ${RESEARCH_BRANCH_NAMES[branch].toLowerCase()} level ${step}.`,
      [record.nationId], [name(record.nationId), branch, String(step)]);
  }
}

/**
 * Announces when a nation strictly overtakes the national research total of the incumbent leader.
 *
 * @param world World to read.
 * @param chronicle Chronicle to update.
 * @param baseline True on the first observation, which only records the incumbent.
 * @param name Resolves a nation id to its display name.
 */
function observeTechLeader(world: WorldState, chronicle: Chronicle, baseline: boolean, name: (id: NationId) => string): void {
  const totals = new Map<NationId, number>();
  for (const nation of world.nations) {
    if (!isNationActive(nation)) continue;
    const levels = world.research?.byNationId.get(nation.id)?.levels;
    if (levels) totals.set(nation.id, Object.values(levels).reduce((sum, level) => sum + level, 0));
  }
  const incumbentTotal = chronicle.techLeaderId === null ? 0 : (totals.get(chronicle.techLeaderId) ?? 0);
  let best: NationId | null = null, bestTotal = Math.max(incumbentTotal, TECH_LEAD_MIN_LEVELS - 1);
  for (const [id, total] of totals) if (total > bestTotal) { best = id; bestTotal = total; }
  const topTotal = Math.max(0, ...totals.values());
  const milestone = Math.floor(topTotal / RESEARCH_MILESTONE_STEP) * RESEARCH_MILESTONE_STEP;
  if (milestone > chronicle.researchMilestone) {
    const holder = [...totals].find(([, total]) => total === topTotal)![0];
    if (!baseline) append(chronicle, world.time.fastTick, "research-milestone", `${name(holder)} has pushed research to level ${milestone}.`, [holder], [name(holder), String(milestone)]);
    chronicle.researchMilestone = milestone;
  }
  if (best === null) return;
  if (!baseline) append(chronicle, world.time.fastTick, "tech-leader", `${name(best)} now leads the world in research.`, [best], [name(best)]);
  chronicle.techLeaderId = best;
}

/**
 * Keeps only the headlines that involve a nation.
 *
 * @param entries Headlines in chronological order.
 * @param nationId Nation to keep, or null to keep everything.
 * @returns The matching headlines in the same order.
 */
export function filterChronicleByNation(entries: readonly ChronicleEntry[], nationId: NationId | null): ChronicleEntry[] {
  return nationId === null ? [...entries] : entries.filter((entry) => entry.nationIds.includes(nationId));
}

/**
 * Formats headlines as plain text, one per line, for sharing.
 *
 * @param entries Headlines in chronological order.
 * @param formatDate Converts a fast tick to a date label.
 * @returns The text, or an empty string when there are no entries.
 */
export function formatChronicleText(entries: readonly ChronicleEntry[], formatDate: (fastTick: number) => string): string {
  return entries.map((entry) => `${formatDate(entry.fastTick)} — ${entry.text}`).join("\n");
}
