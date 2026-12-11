// Lets nations with a common rival sign hidden pacts that are honoured, or leak, when war breaks out.
import { linkCalledWar } from "./called-wars";
import { getRelation, hasTreaty } from "./diplomacy";
import { startDiplomaticWar } from "./diplomatic-crises";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { buildWarAdjacency, findWar, isAtWar } from "./war-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A hidden promise by two nations to stand together against a third. */
export interface SecretPact {
  partyIds: [NationId, NationId];
  targetId: NationId;
  signedYear: number;
}

/** Most pacts that exist at once, years a pact lasts, and the yearly chance (percent) that a new one is signed. */
export const MAX_SECRET_PACTS = 3;
export const SECRET_PACT_YEARS = 20;
export const SIGN_PERCENT = 20;

/** Opinion each party must have of the target, and of each other, for a pact to be signed. */
export const PACT_MAX_TARGET_OPINION = -10;
export const PACT_MIN_PARTNER_OPINION = 10;

/** Yearly chance (percent) that a pact leaks, and the opinion the target loses toward both parties when it does. */
export const LEAK_PERCENT = 12;
export const LEAK_OPINION_LOSS = 15;

/**
 * Signs, leaks and honours secret pacts: a pact is revealed when one party goes to war with the target and the other joins it.
 *
 * @param world World to update.
 */
export function updateSecretPacts(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 27) return;
  const year = getWeatherYear(world);
  const pacts = world.secretPacts ??= [];
  const active = new Set(world.nations.filter(isNationActive).map(({ id }) => id));
  // Expire pacts whose parties are gone or whose term has run out.
  world.secretPacts = pacts.filter((pact) => year - pact.signedYear < SECRET_PACT_YEARS && [...pact.partyIds, pact.targetId].every((id) => active.has(id)));
  for (const pact of [...world.secretPacts]) honourOrLeak(world, pact, year);
  trySign(world, year, active);
}

function honourOrLeak(world: WorldState, pact: SecretPact, year: number): void {
  const [a, b] = pact.partyIds;
  const warA = findWar(world.wars, a, pact.targetId), warB = findWar(world.wars, b, pact.targetId);
  const leader = warA && !warB ? a : warB && !warA ? b : null;
  const follower = leader === a ? b : a;
  if (leader && startDiplomaticWar(world, follower, pact.targetId, "defensive-alliance")) {
    // The joining war counts as an alliance call, so allies of both sides may be drawn in after it.
    const joined = linkCalledWar(world, follower, pact.targetId, (warA ?? warB)!);
    if (joined) joined.callDepth = 1;
    reveal(world, pact, `Secret pact revealed: ${follower} honours its hidden pact with ${leader} and joins the war on ${pact.targetId}.`, [follower, leader]);
    return;
  }
  if (identityHash(`${world.worldSeed ?? 0}:pact-leak:${a}:${b}:${pact.targetId}:${year}`) % 100 < LEAK_PERCENT) {
    for (const party of pact.partyIds) {
      const relation = getRelation(world, party, pact.targetId);
      relation.opinion = Math.max(-100, relation.opinion - LEAK_OPINION_LOSS);
    }
    reveal(world, pact, `Secret pact revealed: ${a} and ${b} were found to have plotted against ${pact.targetId}.`, [a, b, pact.targetId]);
  }
}

function reveal(world: WorldState, pact: SecretPact, message: string, nationIds: NationId[]): void {
  world.secretPacts = (world.secretPacts ?? []).filter((item) => item !== pact);
  recordSimulationEvent(world, { category: "diplomacy", nationIds, message });
}

function trySign(world: WorldState, year: number, active: ReadonlySet<NationId>): void {
  if ((world.secretPacts?.length ?? 0) >= MAX_SECRET_PACTS || identityHash(`${world.worldSeed ?? 0}:pact-sign:${year}`) % 100 >= SIGN_PERCENT) return;
  const wars = buildWarAdjacency(world.wars);
  const ids = [...active].filter((id) => !getSubjectOverlord(world, id)).sort();
  const taken = new Set((world.secretPacts ?? []).flatMap((pact) => [...pact.partyIds, pact.targetId]));
  const options: SecretPact[] = [];
  for (const target of ids) for (const a of ids) for (const b of ids) {
    if (a >= b || a === target || b === target || taken.has(a) || taken.has(b) || taken.has(target)) continue;
    if (isAtWar(a, b, wars) || hasTreaty(world, a, b, "alliance") || getRelation(world, a, b).opinion < PACT_MIN_PARTNER_OPINION) continue;
    if (getRelation(world, a, target).opinion > PACT_MAX_TARGET_OPINION || getRelation(world, b, target).opinion > PACT_MAX_TARGET_OPINION) continue;
    if (hasTreaty(world, a, target, "alliance") || hasTreaty(world, b, target, "alliance")) continue;
    options.push({ partyIds: [a, b], targetId: target, signedYear: year });
  }
  const pact = options[identityHash(`${world.worldSeed ?? 0}:pact-pick:${year}`) % Math.max(1, options.length)];
  if (pact) (world.secretPacts ??= []).push(pact);
}
