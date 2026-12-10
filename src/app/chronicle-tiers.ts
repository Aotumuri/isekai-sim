// Ranks headline kinds by importance so the feed can dim routine news and offer a major-only view.
import type { ChronicleEntryKind } from "../sim/chronicle";

/** 3 = a moment worth a banner, 2 = ordinary news, 1 = routine background events. */
export type ChronicleTier = 1 | 2 | 3;

/** Routine kinds that are shown dimmed. */
export const MINOR_KINDS: ReadonlySet<string> = new Set([
  "research-pact", "breakthrough", "tech-edge", "espionage", "rivalry", "bumper-harvest", "drought", "locust-swarm", "epidemic",
  "earthquake", "eruption", "gold-rush", "golden-age", "wonder-begun", "guarantee", "trade-fair", "mercenary-hired", "great-person",
  "shipment-raided", "trade-embargo", "governorate-integrated", "governorate-founded", "federal-presidency", "came-of-age",
  "doctrine-shift", "succession", "ruler-friendship", "ruler-feud", "regency", "recognition", "comet", "eclipse", "folk-hero", "war-memorial", "great-wall", "victory-parade", "rebuilt-city", "disaster-relief",
  "faith-faded", "unrest", "politics", "diplomacy", "research-milestone", "commander-cautious", "commander-bold", "year-summary", "decade",
]);

/**
 * Classifies a headline kind.
 *
 * @param kind Headline kind.
 * @param majorKinds Kinds important enough for a banner.
 * @returns The kind's tier.
 */
export function getChronicleTier(kind: ChronicleEntryKind, majorKinds: ReadonlySet<ChronicleEntryKind>): ChronicleTier {
  return majorKinds.has(kind) ? 3 : MINOR_KINDS.has(kind) ? 1 : 2;
}
