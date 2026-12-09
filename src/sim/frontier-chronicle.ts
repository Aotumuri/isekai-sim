// Turns exploration, colonial and naval simulation events into World Chronicle headlines with localizable names.
import type { NationId } from "../worldgen/nation";

/** Chronicle kinds written by the frontier and naval systems. */
export const FRONTIER_CHRONICLE_KINDS = [
  "land-discovered", "expedition-lost", "colony-founded", "colony-failed", "colony-grew", "colony-unrest", "colony-self-rule",
  "colony-company", "colony-proprietary", "colony-crushed", "colony-independence", "colony-granted", "naval-supremacy", "naval-supremacy-lost",
  "treasure-fleet-lost", "colony-rivalry", "colony-integrated", "colony-fever", "discovery-leader", "privateers", "pirate-haven", "pirate-raid", "pirate-tribute", "pirate-routed", "pirate-free-port", "sea-battle",
] as const;

/** One of the frontier chronicle kinds. */
export type FrontierChronicleKind = (typeof FRONTIER_CHRONICLE_KINDS)[number];

/** A headline ready to append to the chronicle. */
export interface FrontierHeadline {
  kind: FrontierChronicleKind;
  text: string;
  /** Display names in template order: nations first, then place names. */
  names: string[];
}

interface FrontierRule {
  kind: FrontierChronicleKind;
  /** Anchored pattern over the English event; its capture groups are the place names. */
  pattern: RegExp;
  /** How many leading nation ids of the event become names. */
  nations: number;
  text(names: string[]): string;
}

const RULES: readonly FrontierRule[] = [
  { kind: "land-discovered", pattern: /^Land discovered in .+?: Captain (\w+) sighted unclaimed (\w+)\.$/, nations: 1,
    text: (n) => `Captain ${n[1]} of ${n[0]} sighted the unclaimed land of ${n[2]}.` },
  { kind: "expedition-lost", pattern: /^Expedition lost in .+?: Captain (\w+) and /, nations: 1,
    text: (n) => `Captain ${n[1]} and an expedition from ${n[0]} vanished at sea.` },
  { kind: "colony-founded", pattern: /^Colony founded in .+?: settlers raised an outpost at (\w+)\.$/, nations: 1,
    text: (n) => `${n[0]} founded a colony at ${n[1]}.` },
  { kind: "colony-failed", pattern: /^Colony failed in .+?: settlers were driven from (\w+) by its defenders\.$/, nations: 1,
    text: (n) => `${n[0]}'s settlers were driven from ${n[1]}.` },
  { kind: "colony-grew", pattern: /^Colony grew in .+?: (\w+) became a thriving province\.$/, nations: 1,
    text: (n) => `${n[1]} has grown into a thriving province of ${n[0]}.` },
  { kind: "colony-rivalry", pattern: /^Colonial rivalry in .+?: .+? settled (\w+), a land first sighted by /, nations: 2,
    text: (n) => `${n[1]} settled ${n[2]}, which ${n[0]} had sighted first.` },
  { kind: "privateers", pattern: /^Privateers in .+?: .+? plundered the shipping of /, nations: 2,
    text: (n) => `${n[0]}'s privateers plundered the shipping of ${n[1]}.` },
  { kind: "colony-integrated", pattern: /^Colony integrated in .+?: (\w+) became an ordinary province\.$/, nations: 1,
    text: (n) => `${n[1]} has been integrated into ${n[0]} as an ordinary province.` },
  { kind: "colony-fever", pattern: /^Colonial fever in .+?: fever struck the settlers at (\w+)\.$/, nations: 1,
    text: (n) => `Fever struck the settlers at ${n[1]}, a colony of ${n[0]}.` },
  { kind: "discovery-leader", pattern: /^Age of Discovery in .+?: it has been first to sight (\d+) unknown lands\.$/, nations: 1,
    text: (n) => `${n[0]} leads the age of discovery, first to sight ${n[1]} unknown lands.` },
  { kind: "treasure-fleet-lost", pattern: /^Treasure fleet lost in .+?: the (.+?) seized the tribute of (\w+)\.$/, nations: 1,
    text: (n) => `The ${n[1]} seized the treasure fleet of ${n[0]} bound home from ${n[2]}.` },
  { kind: "colony-unrest", pattern: /^Colonial unrest in .+?: (\w+) grows restless/, nations: 1,
    text: (n) => `${n[1]} grows restless under the rule of ${n[0]}.` },
  { kind: "colony-self-rule", pattern: /^Colonial self-rule in .+?: (\w+) won wide self-rule\.$/, nations: 1,
    text: (n) => `${n[0]} granted its colony ${n[1]} wide self-rule.` },
  { kind: "colony-company", pattern: /^Colonial charter in .+?: (\w+) received a company charter\.$/, nations: 1,
    text: (n) => `${n[0]} handed ${n[1]} to a chartered company that squeezes it for profit.` },
  { kind: "colony-proprietary", pattern: /^Colonial charter in .+?: (\w+) received a proprietary charter\.$/, nations: 1,
    text: (n) => `${n[0]} gave ${n[1]} a proprietary charter to govern itself.` },
  { kind: "colony-crushed", pattern: /^Colonial revolt crushed in .+?: warships restored order in (\w+)\.$/, nations: 1,
    text: (n) => `${n[0]}'s warships crushed the revolt in ${n[1]}.` },
  { kind: "colony-independence", pattern: /^Colonial independence in .+?: (\w+) declared itself /, nations: 2,
    text: (n) => `The colony of ${n[2]} broke away from ${n[0]} as ${n[1]} and took up arms.` },
  { kind: "colony-granted", pattern: /^Colonial independence granted in .+?: (\w+) left as /, nations: 2,
    text: (n) => `${n[0]} granted independence to ${n[1]}, formerly its colony of ${n[2]}.` },
  { kind: "naval-supremacy", pattern: /^Naval supremacy (?:passed )?in /, nations: 2,
    text: (n) => n[1] ? `${n[0]} took command of the seas from ${n[1]}.` : `${n[0]}'s fleet now rules the waves.` },
  { kind: "naval-supremacy-lost", pattern: /^Naval supremacy lost in /, nations: 1,
    text: (n) => `${n[0]} no longer rules the waves, and no fleet does.` },
  { kind: "pirate-haven", pattern: /^Pirate haven: the (.+?) took a base at (\w+)\.$/, nations: 0,
    text: (n) => `The ${n[0]} have raised a pirate haven at ${n[1]}.` },
  { kind: "pirate-raid", pattern: /^Pirate raid in .+?: the (.+?) plundered the harbor\.$/, nations: 1,
    text: (n) => `The ${n[1]} plundered the harbors of ${n[0]}.` },
  { kind: "pirate-tribute", pattern: /^Pirate tribute in .+?: paid the (.+?) to spare its ships\.$/, nations: 1,
    text: (n) => `${n[0]} paid tribute to the ${n[1]}.` },
  { kind: "pirate-routed", pattern: /^Pirates routed in .+?: its fleet destroyed the (.+?) at (\w+)\.$/, nations: 1,
    text: (n) => `${n[0]}'s fleet destroyed the ${n[1]} of ${n[2]}.` },
  { kind: "pirate-free-port", pattern: /^Free port founded in .+?: the (.+?) proclaimed (\w+)\.$/, nations: 1,
    text: (n) => `The ${n[1]} proclaimed the free port of ${n[2]}.` },
  { kind: "sea-battle", pattern: /^Sea battle in .+?: the (\w+ Sea) fleets of .+? clashed; (\d+) ships were lost\.$/, nations: 2,
    text: (n) => `${n[0]} defeated the fleet of ${n[1]} in the ${n[2]}.` },
];

/**
 * Matches a simulation event to a frontier headline.
 *
 * @param message English event message.
 * @param nationIds Nations the event involves, in order.
 * @param name Resolves a nation id to its short display name.
 * @returns The headline, or undefined when the event is not a frontier event.
 */
export function matchFrontierEvent(message: string, nationIds: readonly NationId[], name: (id: NationId) => string): FrontierHeadline | undefined {
  for (const rule of RULES) {
    const match = rule.pattern.exec(message);
    if (!match) continue;
    const ids = nationIds.slice(0, rule.nations);
    if (ids.length < rule.nations && rule.kind !== "naval-supremacy") return undefined;
    const names = [...ids.map(name), ...match.slice(1)];
    if (rule.kind === "naval-supremacy" && names.length === 1) names.push("");
    return { kind: rule.kind, text: rule.text(names), names };
  }
  return undefined;
}
