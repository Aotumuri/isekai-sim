// Declares which headline kinds the spectator features treat as big moments.
import type { ChronicleEntryKind } from "../sim/chronicle";
import { MAJOR_KINDS } from "./chronicle-panel";

/** Moments of religion, commerce, colonies, government, nature and culture that deserve a shot beyond the banner kinds. */
const EXTRA_CINEMA_KINDS: readonly ChronicleEntryKind[] = [
  "holy-war", "holy-city-taken", "faith-schism", "hub-captured", "blockade-began", "colony-independence", "colony-self-rule", "colony-crushed",
  "naval-supremacy", "pirate-haven", "governorate-independence", "federation-secession", "federation-dissolved", "mediation", "cold-war-ended",
  "eruption", "earthquake", "comet", "epidemic", "locust-swarm", "golden-age", "great-person", "culture-leads", "gold-rush", "divine", "epitaph", "prophecy",
];

/** Headline kinds the cinematic camera interrupts the tour for. */
export const CINEMA_HEADLINE_KINDS: ReadonlySet<ChronicleEntryKind> = new Set([...MAJOR_KINDS, ...EXTRA_CINEMA_KINDS]);

/** Headline kinds listed as turning points on the timeline. */
export const TURNING_POINT_KINDS: ReadonlySet<ChronicleEntryKind> = new Set([
  "era-began", "tech-era", "nation-risen", "nation-fell", "capital-fell", "world-war", "resistance", "climate", "eternal-rivalry", "coup", "famous-battle", "hegemon", "federation-formed", "revolution", "cold-war", "personal-union", "world-congress", "wonder-built",
  "holy-war", "holy-city-taken", "faith-founded", "faith-schism", "hub-captured", "blockade-began", "world-depression", "world-boom",
  "colony-founded", "colony-independence", "colony-self-rule", "naval-supremacy", "governorate-independence", "federation-secession", "federation-dissolved",
]);

/** Headline kinds that change the map and so trigger an extra territory snapshot. */
export const SNAPSHOT_KINDS: ReadonlySet<ChronicleEntryKind> = new Set([
  "era-began", "tech-era", "nation-fell", "nation-risen", "world-war", "hegemon", "colony-independence", "governorate-independence", "federation-formed", "federation-secession", "holy-city-taken",
]);
