// Gives long wars a memorable name drawn deterministically from their cause.
import { identityHash } from "./nation-identity";

/** Adjectives a war name can start with, in English. */
export const WAR_NAME_ADJECTIVES = ["Long", "Grey", "Bitter", "Iron", "Pale", "Silent", "Crimson", "Weary"] as const;

/** Nouns by war cause; the key "default" covers every other cause. */
export const WAR_NAME_NOUNS: Readonly<Record<string, readonly string[]>> = {
  succession: ["Succession", "Crown"],
  "trade-dispute": ["Toll", "Harbor"],
  "holy-war": ["Faith", "Altar"],
  revanche: ["Revenge", "Reckoning"],
  default: ["Border", "Frontier", "River", "Plains"],
};

/** A war's name as its parts, so each can be localized. */
export interface WarName {
  adjective: string;
  noun: string;
}

/**
 * Names a war.
 *
 * @param warId Identifier of the war.
 * @param aggressorId Nation that began it.
 * @param cause Recorded cause of the war, if any.
 * @returns The adjective and noun of the war's name.
 */
export function getWarName(warId: string, aggressorId: string, cause?: string): WarName {
  const hash = identityHash(`${warId}:${aggressorId}:warname`);
  const nouns = WAR_NAME_NOUNS[cause ?? "default"] ?? WAR_NAME_NOUNS["default"]!;
  return { adjective: WAR_NAME_ADJECTIVES[hash % WAR_NAME_ADJECTIVES.length]!, noun: nouns[(hash >>> 8) % nouns.length]! };
}
