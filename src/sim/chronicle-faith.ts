// Turns religion, culture and great-person events into localizable chronicle headlines.
import type { ChronicleEntryKind } from "./chronicle";

/** Headline kinds that belong to the faith, culture and great-person systems. */
export const FAITH_CHRONICLE_KINDS = ["faith-founded", "faith-schism", "faith-faded", "holy-city-taken", "holy-war", "holy-war-ended", "culture-leads", "culture-sphere", "culture-shift", "great-person", "great-person-died"] as const;

/** One faith-related headline kind. */
export type FaithChronicleKind = (typeof FAITH_CHRONICLE_KINDS)[number];

/** Faith headlines important enough to flash as a banner. */
export const FAITH_MAJOR_KINDS: readonly FaithChronicleKind[] = ["holy-war", "faith-founded", "faith-schism", "holy-city-taken"];

/** Patterns that recognise the simulation events behind each faith headline. */
export const FAITH_NOTABLE_EVENTS: { pattern: RegExp; kind: ChronicleEntryKind }[] = [
  { pattern: /^Faith founded in /, kind: "faith-founded" },
  { pattern: /^Schism in /, kind: "faith-schism" },
  { pattern: /^Faith faded: /, kind: "faith-faded" },
  { pattern: /^Holy city taken by /, kind: "holy-city-taken" },
  { pattern: /^Holy war: /, kind: "holy-war" },
  { pattern: /^Holy war ended: /, kind: "holy-war-ended" },
  { pattern: /^Culture leads: /, kind: "culture-leads" },
  { pattern: /^Culture sphere: /, kind: "culture-sphere" },
  { pattern: /^Culture shift in /, kind: "culture-shift" },
  { pattern: /^Great person rises in /, kind: "great-person" },
  { pattern: /^Great person died in /, kind: "great-person-died" },
];

/**
 * Tells whether a headline kind is handled by this module.
 *
 * @param kind Kind to test.
 * @returns True for faith, culture and great-person kinds.
 */
export function isFaithKind(kind: string): kind is FaithChronicleKind {
  return (FAITH_CHRONICLE_KINDS as readonly string[]).includes(kind);
}

/**
 * Extracts the names of a faith event and builds its English headline.
 *
 * @param kind Headline kind.
 * @param message Simulation event text.
 * @param nations Display names of the nations the event involves.
 * @returns The names for localization and the English text, or undefined when the message does not parse.
 */
export function describeFaithEvent(kind: FaithChronicleKind, message: string, nations: readonly string[]): { names: string[]; text: string } | undefined {
  const [first = "", second = ""] = nations;
  switch (kind) {
    case "faith-founded": {
      const m = /the prophet (\w+) preaches (.+) in District \d+\.$/.exec(message);
      return m && first ? { names: [first, m[1]!, m[2]!], text: `The prophet ${m[1]} of ${first} preaches ${m[2]}.` } : undefined;
    }
    case "faith-schism": {
      const m = /: (\w+) breaks from (.+) and founds (.+)\.$/.exec(message);
      return m && first ? { names: [first, m[1]!, m[2]!, m[3]!], text: `${m[1]} of ${first} broke from ${m[2]} and founded ${m[3]}.` } : undefined;
    }
    case "faith-faded": {
      const m = /: (.+) has lost its last district\./.exec(message);
      return m ? { names: [m[1]!], text: `${m[1]} has faded from the world.` } : undefined;
    }
    case "holy-city-taken": {
      const m = /: (.+) loses its holy city/.exec(message);
      return m && first && second ? { names: [first, second, m[1]!], text: `${first} has taken the holy city of ${m[1]} from ${second}.` } : undefined;
    }
    case "holy-war": {
      const m = /in the name of (.+)\.$/.exec(message);
      return m && first && second ? { names: [first, second, m[1]!], text: `${first} proclaimed a holy war on ${second} in the name of ${m[1]}.` } : undefined;
    }
    case "holy-war-ended": {
      const m = /forced (\d+) districts? of (.+) to adopt (.+) against/.exec(message);
      if (m && first && second) return { names: [first, second, m[1]!, m[2]!, m[3]!], text: `${first} forced ${m[1]} district${m[1] === "1" ? "" : "s"} of ${m[2]} to adopt ${m[3]} after the holy war with ${second}.` };
      return undefined;
    }
    case "culture-leads": {
      const m = /: (.+) now holds the most districts, (\d+) of (\d+)\./.exec(message);
      return m ? { names: [m[1]!, m[2]!, m[3]!], text: `The ${m[1]} culture now holds the most districts: ${m[2]} of ${m[3]}.` } : undefined;
    }
    case "culture-sphere": {
      const m = /: (.+) now shapes (\d+) nations\./.exec(message);
      return m ? { names: [m[1]!, m[2]!], text: `The ${m[1]} sphere now shapes ${m[2]} nations.` } : undefined;
    }
    case "culture-shift": {
      const m = /follow the (.+) way of life\./.exec(message);
      return m && first ? { names: [first, m[1]!], text: `The people of ${first} now follow the ${m[1]} way of life.` } : undefined;
    }
    case "great-person": {
      const m = /: the (\w+) (\w+) wins lasting fame\./.exec(message);
      return m && first ? { names: [first, m[2]!, m[1]!], text: `The ${m[1]} ${m[2]} of ${first} wins lasting fame.` } : undefined;
    }
    case "great-person-died": {
      const m = /: the (\w+) (\w+) dies after (\d+) years/.exec(message);
      return m && first ? { names: [first, m[2]!, m[1]!, m[3]!], text: `The ${m[1]} ${m[2]} of ${first} has died after ${m[3]} years of fame.` } : undefined;
    }
  }
}
