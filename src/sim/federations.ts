// Lets long-standing, close factions federate into a union with a common market, and lets strained members secede.
import { getRelation } from "./diplomacy";
import { getFactionCohesion, getFactionState, leaveFaction, type Faction } from "./factions";
import type { NationRuntime } from "./nation-runtime";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";
import { COURT_SECESSION_RELIEF, dissolveFederalUnion, getFederalName, getFederalState, updateFederalUnion } from "./federal-union";

/** Slow ticks between federation reviews (one in-world year). */
export const FEDERATION_REVIEW_INTERVAL = 36;

/** Slow ticks a faction must have existed before it can federate (eight years). */
export const FEDERATION_MIN_AGE = 288;

/** Average opinion and trust a faction needs to federate. */
export const FEDERATION_MIN_BOND = 45;

/** Share of eligible factions (percent) that federate in a review. */
export const FEDERATION_FORMATION_PERCENT = 5;

/** Opinion and trust floor between federated members. */
export const FEDERATION_BOND_FLOOR = 70;

/** Yearly treasury cash each member earns from the common market, per other member. */
export const COMMON_MARKET_CASH = 6;

/** Domestic unrest pressure at which a member may secede, and the yearly chance (percent). */
export const SECESSION_UNREST = 60;
export const SECESSION_PERCENT = 20;

/** Years between rotations of a federation's presidency. */
export const PRESIDENCY_TERM_YEARS = 4;

/** Unrest pressure at which the richest peer may bail a member out, the cash it sends and the unrest it relieves. */
export const BAILOUT_UNREST = 50;
export const BAILOUT_CASH = 30;
export const BAILOUT_RELIEF = 20;
/** Cash a peer must hold beyond the bailout to be able to give. */
export const BAILOUT_RESERVE = 100;

/**
 * Lets the richest federal peer steady a restless member with cash before it secedes.
 *
 * @param world World to update.
 * @param members Active members of the federation.
 * @returns Ids of the members that were bailed out.
 */
function bailOutRestlessMembers(world: WorldState, members: NationRuntime[]): string[] {
  const rescued: string[] = [];
  for (const member of members) {
    const unrest = world.domesticUnrest?.byNationId.get(member.id);
    if (!unrest || unrest.pressure < BAILOUT_UNREST) continue;
    const donor = members.filter((peer) => peer.id !== member.id && peer.treasury && peer.treasury.balance >= BAILOUT_CASH + BAILOUT_RESERVE)
      .sort((a, b) => b.treasury!.balance - a.treasury!.balance || a.id.localeCompare(b.id))[0];
    if (!donor || !member.treasury) continue;
    donor.treasury!.balance -= BAILOUT_CASH;
    member.treasury.balance += BAILOUT_CASH;
    unrest.pressure = Math.max(0, unrest.pressure - BAILOUT_RELIEF);
    recordSimulationEvent(world, { category: "politics", nationIds: [donor.id, member.id],
      message: `Federal bailout: ${donor.id} steadies ${member.id} with ${BAILOUT_CASH} cash.` });
    rescued.push(member.id);
  }
  return rescued;
}

/**
 * Tells whether a faction has federated.
 *
 * @param faction Faction to test.
 * @returns True once the members have formed a federation.
 */
export function isFederation(faction: Faction): boolean {
  return faction.federalSince !== undefined;
}

function isEligible(world: WorldState, faction: Faction): boolean {
  if (isFederation(faction) || faction.memberIds.length < 2 || world.time.slowTick - faction.createdAtSlowTick < FEDERATION_MIN_AGE) return false;
  const members = faction.memberIds.map((id) => world.nations.find((nation) => nation.id === id));
  if (members.some((nation) => !nation || !isNationActive(nation))) return false;
  const cohesion = getFactionCohesion(world, faction);
  return cohesion.opinion >= FEDERATION_MIN_BOND && cohesion.trust >= FEDERATION_MIN_BOND;
}

/**
 * Elects a new federal president from the other members once a term has elapsed.
 *
 * @param world World to update.
 * @param faction A federated faction.
 */
function rotatePresidency(world: WorldState, faction: Faction): void {
  const termSlowTicks = PRESIDENCY_TERM_YEARS * FEDERATION_REVIEW_INTERVAL;
  if (((world.time.slowTick - faction.federalSince!) / FEDERATION_REVIEW_INTERVAL) % PRESIDENCY_TERM_YEARS !== 0 ||
    world.time.slowTick - faction.federalSince! < termSlowTicks) return;
  // The council elects the next president: weight of land and the other members' goodwill, plus a seeded swing.
  const score = (id: string) => (world.nations.find((nation) => nation.id === id)?.macroRegionIds.length ?? 0) * 2 +
    faction.memberIds.filter((other) => other !== id).reduce((sum, other) => sum + getRelation(world, other, id as typeof faction.leaderId).opinion, 0) / Math.max(1, faction.memberIds.length - 1) * 0.2 +
    identityHash(`${world.worldSeed ?? 0}:${faction.id}:president:${id}:${world.time.slowTick}`) % 10;
  const next = [...faction.memberIds].filter((id) => id !== faction.leaderId).sort((a, b) => score(b) - score(a) || a.localeCompare(b))[0];
  if (!next || next === faction.leaderId) return;
  faction.leaderId = next;
  getFactionState(world).version += 1;
  recordSimulationEvent(world, { category: "politics", nationIds: [next],
    message: `Federal presidency: ${next} takes the chair of ${faction.name}.` });
}

/**
 * Reviews every faction once a year: close ones federate, federated members trade and bond, and strained members may secede.
 *
 * @param world World to update.
 */
export function updateFederations(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || !world.factions?.factions.length ||
    world.time.slowTick === 0 || world.time.slowTick % FEDERATION_REVIEW_INTERVAL !== 0) return;
  for (const faction of [...getFactionState(world).factions]) {
    if (!isFederation(faction)) {
      if (!isEligible(world, faction) || identityHash(`${world.worldSeed ?? 0}:${faction.id}:federate:${world.time.slowTick}`) % 100 >= FEDERATION_FORMATION_PERCENT) continue;
      faction.federalSince = world.time.slowTick;
      getFederalState(faction);
      faction.name = getFederalName(world, faction);
      getFactionState(world).version += 1;
      recordSimulationEvent(world, { category: "politics", nationIds: [...faction.memberIds],
        message: `Federation formed: ${faction.name} unites ${faction.memberIds.length} nations.` });
      continue;
    }
    if (faction.memberIds.length < 2) {
      // A federation left with a single member is only a name.
      const name = faction.name;
      dissolveFederalUnion(world, faction);
      delete faction.federalSince;
      recordSimulationEvent(world, { category: "politics", nationIds: [...faction.memberIds],
        message: `Federation dissolved: ${name} no longer has enough members.` });
      continue;
    }
    const members = faction.memberIds.map((id) => world.nations.find((nation) => nation.id === id)!).filter(Boolean);
    rotatePresidency(world, faction);
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
      const relation = getRelation(world, members[i]!.id, members[j]!.id);
      relation.opinion = Math.max(relation.opinion, FEDERATION_BOND_FLOOR);
      relation.trust = Math.max(relation.trust, FEDERATION_BOND_FLOOR);
      relation.tension = 0;
    }
    for (const member of members) {
      if (member.treasury) member.treasury.balance += COMMON_MARKET_CASH * (members.length - 1) * (getFederalState(faction).customsUnion ? 2 : 1);
    }
    bailOutRestlessMembers(world, members);
    updateFederalUnion(world, faction, members);
    for (const member of members) {
      const unrest = world.domesticUnrest?.byNationId.get(member.id);
      if (!unrest || unrest.pressure < SECESSION_UNREST || faction.memberIds.length < 2) continue;
      if (identityHash(`${world.worldSeed ?? 0}:${member.id}:secede:${world.time.slowTick}`) % 100 >= SECESSION_PERCENT + Math.round((getFederalState(faction).autonomy - 50) / 5) - (getFederalState(faction).court ? COURT_SECESSION_RELIEF : 0)) continue;
      const name = faction.name;
      leaveFaction(world, member.id, "secession");
      // A secession scare pushes the survivors to devolve power.
      const federal = getFederalState(faction);
      federal.autonomy = Math.min(100, federal.autonomy + 10);
      recordSimulationEvent(world, { category: "politics", nationIds: [member.id, ...faction.memberIds],
        message: `Secession from federation: ${member.id} breaks away from ${name}.` });
      if (faction.memberIds.length < 2) {
        dissolveFederalUnion(world, faction);
        delete faction.federalSince;
        recordSimulationEvent(world, { category: "politics", nationIds: [...faction.memberIds],
          message: `Federation dissolved: ${name} no longer has enough members.` });
        break;
      }
    }
  }
}
