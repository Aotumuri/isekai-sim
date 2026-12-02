// Localized display names for game concepts that the simulation stores as English identifiers.
import { tr, type MessageKey } from "./i18n";

const RESOURCE_KEYS: Readonly<Record<string, MessageKey>> = {
  steel: "resSteel", fuel: "resFuel", weapons: "resWeapons", food: "resFood", cash: "resCash",
  copper: "resCopper", rubber: "resRubber", tungsten: "resTungsten",
};
const FAMILY_KEYS: Readonly<Record<string, MessageKey>> = { Infantry: "famInfantry", Tank: "famTank", CombatShip: "famCombatShip", TransportShip: "famTransportShip" };
const BRANCH_KEYS: Readonly<Record<string, MessageKey>> = {
  firepower: "brFirepower", reliability: "brReliability", materials: "brMaterials", fuel: "brFuel", logistics: "brLogistics",
  production: "brProduction", armor: "brArmor", mobility: "brMobility", handling: "brHandling", capacity: "brCapacity",
};
const DOCTRINE_KEYS: Readonly<Record<string, MessageKey>> = {
  expansionist: "docExpansionist", merchant: "docMercantile", technocrat: "docTechnocratic", guardian: "docDefensive", pragmatist: "docPragmatic", isolationist: "docIsolationist",
};
const TREATY_KEYS: Readonly<Record<string, MessageKey>> = { alliance: "treatyAlliance", trade: "treatyTrade", "non-aggression": "treatyNonAggression", truce: "treatyTruce", research: "treatyResearch", dynastic: "treatyDynastic", cultural: "treatyCultural", guarantee: "treatyGuarantee" };

const CAMPAIGN_MODE_KEYS: Readonly<Record<string, MessageKey>> = { defend: "campDefend", "limited-offensive": "campOffensive", consolidate: "campConsolidate", "seek-peace": "campSeekPeace" };
const CAMPAIGN_REASON_KEYS: Readonly<Record<string, MessageKey>> = {
  "capital-emergency": "campRCapital", "food-runway": "campRFood", "cost-limit": "campRCost", "objectives-secured": "campRSecured",
  "replacement-shortage": "campRShortage", "national-force-deficit": "campRDeficit", "affordable-opportunity": "campROpportunity", "preserve-force": "campRPreserve",
  "war-membership-changed": "campRWars", "priority-opponent-changed": "campRFoe", "agreement-availability-changed": "campRAgreement", "military-effort-changed": "campREffort",
};

const CAMPAIGN_VALUE_KEYS: Readonly<Record<string, MessageKey>> = { defend: "campRValueDefend", "limited-offensive": "campRValueOffensive", consolidate: "campRValueConsolidate", "seek-peace": "campRValuePeace" };
const IDEOLOGY_KEYS: Readonly<Record<string, MessageKey>> = { communism: "ideCommunism", capitalism: "ideCapitalism", cohesionism: "ideCohesionism", "avian-supremacy": "ideAvianSupremacy" };

const lookup = (table: Readonly<Record<string, MessageKey>>, id: string): string => (table[id] ? tr(table[id]!) : id);

/** Localized name of a tradable or strategic resource. */
export const getResourceName = (id: string): string => lookup(RESOURCE_KEYS, id);
/** Localized name of an equipment family. */
export const getFamilyName = (id: string): string => lookup(FAMILY_KEYS, id);
/** Localized name of a research branch. */
export const getBranchName = (id: string): string => lookup(BRANCH_KEYS, id);
/** Localized name of a national doctrine. */
export const getDoctrineName = (id: string): string => lookup(DOCTRINE_KEYS, id);
/** Localized name of a war-campaign stance. */
export const getCampaignModeName = (id: string): string => lookup(CAMPAIGN_MODE_KEYS, id);
/** Localized explanation of why a war campaign adopted its stance; unknown reasons are returned as they are. */
export const getCampaignReasonName = (id: string): string => {
  // Expected-value decisions carry the chosen mode: "expected-value:<mode>:<opponent>".
  if (id.startsWith("expected-value:")) return lookup(CAMPAIGN_VALUE_KEYS, id.split(":")[1] ?? "");
  return lookup(CAMPAIGN_REASON_KEYS, id);
};
/** Localized name of a treaty type. */
export const getTreatyName = (id: string): string => lookup(TREATY_KEYS, id);

/** Ids of every identifier that has a localized name, for completeness tests. */
export const NAMED_IDENTIFIERS = {
  resources: Object.keys(RESOURCE_KEYS), families: Object.keys(FAMILY_KEYS), branches: Object.keys(BRANCH_KEYS),
  doctrines: Object.keys(DOCTRINE_KEYS), treaties: Object.keys(TREATY_KEYS), ideologies: Object.keys(IDEOLOGY_KEYS),
} as const;

/**
 * Localized display name of an ideology; custom ideologies keep their own name.
 *
 * @param ideology Ideology id and its default English name.
 * @returns The name in the active UI language.
 */
export const getIdeologyName = (ideology: { id: string; name: string }): string => (IDEOLOGY_KEYS[ideology.id] ? tr(IDEOLOGY_KEYS[ideology.id]!) : ideology.name);

/**
 * Localized label for an ideological affinity score.
 *
 * @param affinity Affinity from -1 to 1.
 * @returns A short label in the active UI language.
 */
export const getAffinityLabel = (affinity: number): string => tr(affinity >= 0.75 ? "affAligned" : affinity <= -0.75 ? "affOpposed" : affinity <= -0.5 ? "affConflicting" : "affDifferent");
