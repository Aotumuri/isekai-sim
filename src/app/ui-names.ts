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
const TREATY_KEYS: Readonly<Record<string, MessageKey>> = { alliance: "treatyAlliance", trade: "treatyTrade", "non-aggression": "treatyNonAggression", truce: "treatyTruce" };

const lookup = (table: Readonly<Record<string, MessageKey>>, id: string): string => (table[id] ? tr(table[id]!) : id);

/** Localized name of a tradable or strategic resource. */
export const getResourceName = (id: string): string => lookup(RESOURCE_KEYS, id);
/** Localized name of an equipment family. */
export const getFamilyName = (id: string): string => lookup(FAMILY_KEYS, id);
/** Localized name of a research branch. */
export const getBranchName = (id: string): string => lookup(BRANCH_KEYS, id);
/** Localized name of a national doctrine. */
export const getDoctrineName = (id: string): string => lookup(DOCTRINE_KEYS, id);
/** Localized name of a treaty type. */
export const getTreatyName = (id: string): string => lookup(TREATY_KEYS, id);

/** Ids of every identifier that has a localized name, for completeness tests. */
export const NAMED_IDENTIFIERS = {
  resources: Object.keys(RESOURCE_KEYS), families: Object.keys(FAMILY_KEYS), branches: Object.keys(BRANCH_KEYS),
  doctrines: Object.keys(DOCTRINE_KEYS), treaties: Object.keys(TREATY_KEYS),
} as const;
