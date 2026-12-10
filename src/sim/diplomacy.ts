import { giveRelicDowry } from "./relics";
import { CRISIS_TRUCE_SLOW_TICKS, TREATY_DURATION_SLOW_TICKS } from "./diplomatic-time";
import { DAYS_PER_SLOW_TICK, daysToSlowTicks, slowTicksToDays, yearsToDays } from "./time";
import type { TerritorialClaimDeferral, TerritorialClaimObjective, TerritorialClaimOutcome } from "./territorial-claim-objective";
import { getManualGovernmentId } from "./player-nation";
import { areSubjectPartners, getSubjectOverlord } from "./subject-governments";
import { getIdeologicalAffinity } from "./ideology-relations";
import { getPublicOutrage } from "./persecution-reaction";
import type { MesoRegionId } from "../worldgen/meso-region";
import { areFactionPartners } from "./factions";
import type { NationId } from "../worldgen/nation";
import { getNationCharacter } from "./nation-character";
import { isNationPresent } from "./nation-active";
import { getWarDeclarationMode, hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationRuntime } from "./nation-runtime";
import { findHegemon, HEGEMON_FEAR_OPINION } from "./hegemon";
import { countWonders, WONDER_ADMIRATION_OPINION } from "./harvest-weather";
import { getRulerRapport } from "./ruler-rapport";

export { findHegemon, HEGEMON_FEAR_OPINION, HEGEMON_LAND_SHARE } from "./hegemon";
import { recordTreatyIncident, treatyRisk } from "./treaty-credibility";
import { getAdjacentNationPairs } from "./world-cache";
import { buildWarAdjacency, findWar, isAtWar, normalizeWarPair } from "./war-state";
import type { WorldState } from "./world-state";

export type TreatyType = "non-aggression" | "trade" | "alliance" | "truce" | "research" | "dynastic" | "cultural" | "guarantee";
export interface Treaty { type: TreatyType; expiresAtSlowTick: number; negotiatedPeace?: boolean }
export interface DiplomaticCrisis {
  aggressorId: NationId;
  openedAtSlowTick: number;
  deadlineSlowTick: number;
  demand: "concessions" | "containment" | "territory";
  regionIds?: MesoRegionId[];
  claimObjective?: TerritorialClaimObjective;
}
export interface DiplomaticRelation {
  nationAId: NationId;
  nationBId: NationId;
  opinion: number;
  trust: number;
  tension: number;
  grievance: number;
  treaties: Treaty[];
  crisis: DiplomaticCrisis | null;
  deferredClaims?: Map<NationId, TerritorialClaimDeferral>;
  cooldownUntilSlowTick: number;
  nextBorderIncidentAt?: number;
  factionSanctionsUntil?: number;
  defensePact?: { against: NationId; expiresAt: number };
  publicOutrage?: Map<NationId, { level: number; at: number }>;
  territorialSettlement?: { aggressorId: NationId; regionIds: MesoRegionId[]; atSlowTick: number };
}
export interface DiplomacyState {
  relations: Map<string, DiplomaticRelation>;
  claimOutcomeHistory?: TerritorialClaimOutcome[];
  influenceByNationId: Map<NationId, number>;
  fatigueByWarId: Map<string, number>;
  lastRelationsSlowTick: number;
  lastCrisisSlowTick: number;
  lastPeaceSlowTick: number;
  lastTradeSlowTick: number;
  lastAidSlowTick: number;
  treatiesSigned: number;
  declarations: number;
  /** Wars started so far, counted by the cause each one carries. */
  declarationsByCause?: Record<string, number>;
  crisesOpened: number;
  crisesResolved: number;
  peaceAgreements: number;
  defensiveInterventions: number;
  tradeDeliveries: number;
  aidDeliveries: number;
}

export function getDiplomacyState(world: WorldState): DiplomacyState {
  return world.diplomacy ??= { relations: new Map(), influenceByNationId: new Map(),
    fatigueByWarId: new Map(), lastRelationsSlowTick: -10, lastCrisisSlowTick: -10, lastPeaceSlowTick: -10,
    lastTradeSlowTick: -20, lastAidSlowTick: -30, treatiesSigned: 0, declarations: 0,
    crisesOpened: 0, crisesResolved: 0, peaceAgreements: 0, defensiveInterventions: 0,
    tradeDeliveries: 0, aidDeliveries: 0 };
}

/**
 * Counts the active research pacts a nation has signed.
 *
 * @param world World to read.
 * @param nationId Nation whose partners are counted.
 * @returns Number of unexpired research treaties.
 */
export function countResearchPartners(world: WorldState, nationId: NationId): number {
  let count = 0;
  for (const relation of world.diplomacy?.relations.values() ?? []) {
    if ((relation.nationAId === nationId || relation.nationBId === nationId) &&
      relation.treaties.some((treaty) => treaty.type === "research" && treaty.expiresAtSlowTick > world.time.slowTick)) count += 1;
  }
  return count;
}

function isMonarchy(nation: NationRuntime): boolean {
  return nation.politics?.system === "monarchy";
}

export function relationKey(a: NationId, b: NationId): string { return normalizeWarPair(a, b).join(":"); }
export function getRelation(world: WorldState, a: NationId, b: NationId, readOnly = false): DiplomaticRelation {
  const state = readOnly ? world.diplomacy : getDiplomacyState(world);
  const key = relationKey(a, b);
  let relation = state?.relations.get(key);
  if (!relation) {
    const [nationAId, nationBId] = normalizeWarPair(a, b);
    const first = getNationCharacter(world, a, readOnly), second = getNationCharacter(world, b, readOnly);
    const affinity = (first.cooperation + second.cooperation - 1) * 35 -
      Math.abs(first.aggression - second.aggression) * 15 + getIdeologicalAffinity(world, a, b, readOnly) * 14;
    relation = { nationAId, nationBId, opinion: affinity, trust: 40, tension: 10,
      grievance: 0, treaties: [], crisis: null, cooldownUntilSlowTick: 0 };
    if (!readOnly) state!.relations.set(key, relation);
  }
  return relation;
}

export function hasTreaty(world: WorldState, a: NationId, b: NationId, type: TreatyType, readOnly = false): boolean {
  return (readOnly ? world.diplomacy : getDiplomacyState(world))?.relations.get(relationKey(a, b))?.treaties.some((treaty) =>
    treaty.type === type && treaty.expiresAtSlowTick > world.time.slowTick) ?? false;
}
/** Exile governments oppose occupiers through their host's continuing war. */
export function hasExileConflict(world: WorldState, a: NationId, b: NationId): boolean {
  const hostile = (id: NationId, enemy: NationId) => {
    const record = world.exileGovernments?.byNationId.get(id);
    return record?.status === "exiled" && record.enemyIds.includes(enemy) && world.wars.some((war) =>
      (war.nationAId === record.hostId && war.nationBId === enemy) || (war.nationBId === record.hostId && war.nationAId === enemy));
  };
  return hostile(a, b) || hostile(b, a);
}
export function isDiplomaticallyProtected(world: WorldState, a: NationId, b: NationId): boolean {
  return areSubjectPartners(world, a, b) || areFactionPartners(world, a, b) || !!world.tributes?.some((t) => (t.overlordId === a && t.tributaryId === b) || (t.overlordId === b && t.tributaryId === a)) || !!getDefensePact(world, a, b) ||
    (["truce", "non-aggression", "alliance"] as const).some((type) => hasTreaty(world, a, b, type));
}

export function getDefensePact(world: WorldState, a: NationId, b: NationId): DiplomaticRelation["defensePact"] {
  if (!hasPoliticalTurbulence(world)) return;
  const pact = world.diplomacy?.relations.get(relationKey(a, b))?.defensePact;
  return pact && pact.expiresAt > world.time.slowTick ? pact : undefined;
}
const INITIAL_DIPLOMATIC_INFLUENCE = 30;

export function getInfluence(world: WorldState, nationId: NationId, readOnly = false): number {
  if (readOnly) return world.diplomacy?.influenceByNationId.get(nationId) ?? INITIAL_DIPLOMATIC_INFLUENCE;
  const influence = getDiplomacyState(world).influenceByNationId;
  if (!influence.has(nationId)) influence.set(nationId, INITIAL_DIPLOMATIC_INFLUENCE);
  return influence.get(nationId)!;
}
export function spendInfluence(world: WorldState, nationId: NationId, amount: number): boolean {
  const available = getInfluence(world, nationId);
  if (available < amount) return false;
  getDiplomacyState(world).influenceByNationId.set(nationId, available - amount);
  return true;
}

export function requiredTreatyTrust(type: Exclude<TreatyType, "truce">, a: NationRuntime, b: NationRuntime, now: number): number {
  const risk = Math.max(treatyRisk(a, now), treatyRisk(b, now));
  return type === "alliance" ? 55 + risk / 2 : type === "trade" ? 30 + risk / 4 : type === "research" ? 35 + risk / 4 : type === "dynastic" ? 40 + risk / 4 : type === "cultural" ? 25 : type === "guarantee" ? 35 : 30;
}

/** Opinion the partner must hold of the proposer before it signs a treaty of this type. */
export function getTreatyOpinionThreshold(type: Exclude<TreatyType, "truce">): number {
  return type === "alliance" ? 55 : type === "research" ? 25 : type === "dynastic" ? 30 : type === "cultural" ? 15 : type === "guarantee" ? 30 : type === "non-aggression" ? 20 : 10;
}

/** Influence a treaty of this type costs the proposer. */
export function getTreatyInfluenceCost(type: Exclude<TreatyType, "truce">): number {
  return type === "alliance" ? 20 : type === "research" ? 10 : type === "dynastic" ? 15 : type === "cultural" ? 6 : type === "guarantee" ? 12 : type === "non-aggression" ? 12 : 8;
}

/** Why a diplomatic action cannot succeed right now; `need`/`have` give the numbers behind it. */
export interface DiplomacyIssue {
  code: "war" | "exile" | "already" | "subject" | "outrage" | "crisis" | "opinion" | "trust" | "influence" | "unavailable";
  need?: number;
  have?: number;
}

/**
 * Explains why a treaty proposal would fail, mirroring `proposeTreaty` without side effects.
 *
 * @param world World to read.
 * @param proposerId Nation that proposes.
 * @param partnerId Nation that would sign.
 * @param type Treaty type.
 * @returns The first blocking reason, or undefined when the proposal would be accepted.
 */
export function getTreatyIssue(world: WorldState, proposerId: NationId, partnerId: NationId, type: Exclude<TreatyType, "truce">): DiplomacyIssue | undefined {
  const proposer = world.nations.find(({ id }) => id === proposerId);
  const partner = world.nations.find(({ id }) => id === partnerId);
  if (getWarDeclarationMode(world) !== "diplomacy" || !proposer || !partner || !isNationPresent(world, proposer) || !isNationPresent(world, partner)) return { code: "unavailable" };
  if (isAtWar(proposerId, partnerId, buildWarAdjacency(world.wars))) return { code: "war" };
  if (hasExileConflict(world, proposerId, partnerId)) return { code: "exile" };
  if (hasTreaty(world, proposerId, partnerId, type, true)) return { code: "already" };
  if (type === "dynastic" && !(isMonarchy(proposer) && isMonarchy(partner))) return { code: "unavailable" };
  if (type === "alliance" && (getSubjectOverlord(world, proposerId) || getSubjectOverlord(world, partnerId))) return { code: "subject" };
  const relation = getRelation(world, proposerId, partnerId, true);
  if (type !== "non-aggression" && Math.max(getPublicOutrage(world, proposerId, partnerId), getPublicOutrage(world, partnerId, proposerId)) >= 55) return { code: "outrage" };
  if (relation.crisis) return { code: "crisis" };
  const opinion = Math.round(relation.opinion), need = getTreatyOpinionThreshold(type);
  if (opinion < need) return { code: "opinion", need, have: opinion };
  const trustNeeded = Math.ceil(requiredTreatyTrust(type, proposer, partner, world.time.slowTick)), trust = Math.round(relation.trust);
  if (trust < trustNeeded) return { code: "trust", need: trustNeeded, have: trust };
  const cost = getTreatyInfluenceCost(type), have = Math.floor(getInfluence(world, proposerId, true));
  if (have < cost) return { code: "influence", need: cost, have };
  return undefined;
}

/**
 * Days left on a treaty between two nations, or 0 when none is in force.
 *
 * @param world World to read.
 * @param a One nation.
 * @param b The other nation.
 * @param type Treaty type to look for.
 * @returns Whole days remaining, rounded up.
 */
export function getTreatyDaysLeft(world: WorldState, a: NationId, b: NationId, type: TreatyType): number {
  const treaty = world.diplomacy?.relations.get(relationKey(a, b))?.treaties.find((item) => item.type === type && item.expiresAtSlowTick > world.time.slowTick);
  return treaty ? Math.ceil((treaty.expiresAtSlowTick - world.time.slowTick) * DAYS_PER_SLOW_TICK) : 0;
}

/** Influence a diplomatic mission costs. */
export const IMPROVE_RELATIONS_COST = 10;

/**
 * Explains why a diplomatic mission would fail, mirroring `improveRelations` without side effects.
 *
 * @param world World to read.
 * @param nationId Nation that sends the mission.
 * @param partnerId Nation that receives it.
 * @returns The first blocking reason, or undefined when the mission can go.
 */
export function getImproveRelationsIssue(world: WorldState, nationId: NationId, partnerId: NationId): DiplomacyIssue | undefined {
  if (getWarDeclarationMode(world) !== "diplomacy" || nationId === partnerId) return { code: "unavailable" };
  if (isAtWar(nationId, partnerId, buildWarAdjacency(world.wars))) return { code: "war" };
  if (hasExileConflict(world, nationId, partnerId)) return { code: "exile" };
  const have = Math.floor(getInfluence(world, nationId, true));
  return have < IMPROVE_RELATIONS_COST ? { code: "influence", need: IMPROVE_RELATIONS_COST, have } : undefined;
}

export function proposeTreaty(world: WorldState, proposerId: NationId, partnerId: NationId,
  type: Exclude<TreatyType, "truce">): boolean {
  if (getWarDeclarationMode(world) !== "diplomacy" || proposerId === partnerId) return false;
  const proposer = world.nations.find(({ id }) => id === proposerId);
  const partner = world.nations.find(({ id }) => id === partnerId);
  if (!proposer || !partner || !isNationPresent(world, proposer) || !isNationPresent(world, partner)) return false;
  if (isAtWar(proposerId, partnerId, buildWarAdjacency(world.wars)) || hasExileConflict(world, proposerId, partnerId) || hasTreaty(world, proposerId, partnerId, type)) return false;
  if (type === "dynastic" && !(isMonarchy(proposer) && isMonarchy(partner))) return false;
  if (type === "alliance" && (getSubjectOverlord(world, proposerId) || getSubjectOverlord(world, partnerId))) return false;
  const relation = getRelation(world, proposerId, partnerId);
  if (type !== "non-aggression" && Math.max(getPublicOutrage(world, proposerId, partnerId), getPublicOutrage(world, partnerId, proposerId)) >= 55) return false;
  const threshold = getTreatyOpinionThreshold(type);
  const cost = getTreatyInfluenceCost(type);
  const trustNeeded = requiredTreatyTrust(type, proposer, partner, world.time.slowTick);
  if (relation.crisis || relation.opinion < threshold || relation.trust < trustNeeded ||
    !spendInfluence(world, proposerId, cost)) return false;
  // An expired treaty of the same type may not have been pruned yet; replace it instead of duplicating.
  relation.treaties = relation.treaties.filter((treaty) => treaty.type !== type || treaty.expiresAtSlowTick > world.time.slowTick);
  relation.treaties.push({ type, expiresAtSlowTick: world.time.slowTick + TREATY_DURATION_SLOW_TICKS[type] });
  relation.trust = clamp(relation.trust + 5, 0, 100);
  relation.tension = Math.max(0, relation.tension - 15);
  getDiplomacyState(world).treatiesSigned += 1;
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [proposerId, partnerId],
    message: `${proposerId} and ${partnerId} signed ${type}.` });
  if (type === "dynastic") giveRelicDowry(world, proposerId, partnerId);
  return true;
}

export const TRUCE_EXTENSION = {
  cost: 10,
  durationSlowTicks: daysToSlowTicks(yearsToDays(3)),
  negotiationWindowSlowTicks: daysToSlowTicks(yearsToDays(1)),
} as const;

function getActiveTruce(world: WorldState, relation: DiplomaticRelation): Treaty | undefined {
  return relation.treaties.find((treaty) =>
    treaty.type === "truce" && treaty.expiresAtSlowTick > world.time.slowTick);
}

export function getTruceExtensionIssue(world: WorldState, proposer: NationId, partner: NationId): string | null {
  const relation = world.diplomacy?.relations.get(relationKey(proposer, partner));
  const truce = relation && getActiveTruce(world, relation);
  if (getWarDeclarationMode(world) !== "diplomacy" || proposer === partner || !relation || !truce ||
    findWar(world.wars, proposer, partner) || hasExileConflict(world, proposer, partner) ||
    ![proposer, partner].every((id) => world.nations.some((nation) => nation.id === id && isNationPresent(world, nation)))) {
    return "Both nations need an active truce.";
  }
  if (relation.territorialSettlement && truce.expiresAtSlowTick === relation.territorialSettlement.atSlowTick + CRISIS_TRUCE_SLOW_TICKS) {
    return "Territorial settlement truces have fixed terms.";
  }
  if (truce.expiresAtSlowTick - world.time.slowTick > TRUCE_EXTENSION.negotiationWindowSlowTicks) {
    return `Available in the last ${slowTicksToDays(TRUCE_EXTENSION.negotiationWindowSlowTicks)} days of the truce.`;
  }
  if (relation.crisis || relation.opinion < 0 || relation.trust < 50 || relation.tension > 35) {
    return "The partner requires neutral opinion, 50 trust, tension at most 35 and no active crisis.";
  }
  return getInfluence(world, proposer) < TRUCE_EXTENSION.cost ? "Insufficient influence." : null;
}

export function extendTruce(world: WorldState, proposer: NationId, partner: NationId): boolean {
  if (getTruceExtensionIssue(world, proposer, partner) || !spendInfluence(world, proposer, TRUCE_EXTENSION.cost)) return false;
  const relation = getRelation(world, proposer, partner);
  getActiveTruce(world, relation)!.expiresAtSlowTick += TRUCE_EXTENSION.durationSlowTicks;
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [proposer, partner],
    message: `${proposer} and ${partner} extended their truce by ${slowTicksToDays(TRUCE_EXTENSION.durationSlowTicks)} days.` });
  return true;
}

export function breakTreaty(world: WorldState, breakerId: NationId, partnerId: NationId, type: TreatyType): boolean {
  const relation = getRelation(world, breakerId, partnerId);
  if (!hasTreaty(world, breakerId, partnerId, type) || type === "truce") return false;
  relation.treaties = relation.treaties.filter((treaty) => treaty.type !== type);
  relation.opinion = clamp(relation.opinion - 25, -100, 100);
  relation.trust = Math.max(0, relation.trust - 25);
  relation.grievance = Math.min(100, relation.grievance + 20);
  relation.tension = Math.min(100, relation.tension + 15);
  relation.cooldownUntilSlowTick = world.time.slowTick + 40;
  const breaker = world.nations.find(({ id }) => id === breakerId);
  if (breaker) recordTreatyIncident(breaker, world.time.slowTick, type === "alliance" ? 25 : 15);
  // Breaking a promise is visible to other partners too.
  for (const other of getDiplomacyState(world).relations.values()) {
    if (other !== relation && (other.nationAId === breakerId || other.nationBId === breakerId)) other.trust = Math.max(0, other.trust - 5);
  }
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [breakerId, partnerId],
    message: `${breakerId} broke the ${type} treaty with ${partnerId}, damaging its credibility with other governments.` });
  return true;
}

export function improveRelations(world: WorldState, nationId: NationId, partnerId: NationId): boolean {
  if (getWarDeclarationMode(world) !== "diplomacy" || nationId === partnerId ||
    isAtWar(nationId, partnerId, buildWarAdjacency(world.wars)) || hasExileConflict(world, nationId, partnerId)) return false;
  if (![nationId, partnerId].every((id) => world.nations.some((nation) => nation.id === id && isNationPresent(world, nation)))) return false;
  if (!spendInfluence(world, nationId, IMPROVE_RELATIONS_COST)) return false;
  const relation = getRelation(world, nationId, partnerId);
  relation.opinion = Math.min(100, relation.opinion + 10);
  relation.trust = Math.min(100, relation.trust + 3);
  relation.tension = Math.max(0, relation.tension - 8);
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [nationId, partnerId],
    message: `${nationId} sent a diplomatic mission to ${partnerId}.` });
  return true;
}

export function updateDiplomaticRelations(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy") return;
  const state = getDiplomacyState(world), now = world.time.slowTick;
  if (now - state.lastRelationsSlowTick < 10) return;
  state.lastRelationsSlowTick = now;
  const active = new Map(world.nations.filter((nation) => isNationPresent(world, nation)).map((nation) => [nation.id, nation]));
  for (const id of active.keys()) state.influenceByNationId.set(id, Math.min(100, getInfluence(world, id) + 3));
  const contacts = [...getAdjacentNationPairs(world), ...world.strategicThreatObservation.exposures.map((exposure) =>
    [exposure.observerNationId, exposure.threatNationId] as [NationId, NationId])];
  for (const [a, b] of contacts) if (active.has(a) && active.has(b) && a !== b) getRelation(world, a, b);
  const wars = buildWarAdjacency(world.wars);
  const rebuilding = new Set<NationId>();
  for (const district of world.industrialRecovery?.values() ?? []) rebuilding.add(district.owner);
  const player = getManualGovernmentId(world);
  // Lesser powers draw together against a runaway hegemon.
  const hegemonId = findHegemon([...active.values()]);
  for (const [key, relation] of state.relations) {
    const a = relation.nationAId, b = relation.nationBId;
    const nationA = active.get(a), nationB = active.get(b);
    if (!nationA || !nationB) { state.relations.delete(key); continue; }
    const expired = relation.treaties.filter((treaty) => treaty.expiresAtSlowTick <= now);
    for (const treaty of expired) recordSimulationEvent(world, { category: "diplomacy", nationIds: [a, b],
      message: `${a} and ${b}: ${treaty.type} expired.` });
    relation.treaties = relation.treaties.filter((treaty) => treaty.expiresAtSlowTick > now);
    if (isAtWar(a, b, wars) || hasExileConflict(world, a, b)) { relation.opinion = Math.max(-100, relation.opinion - 3); continue; }
    const first = getNationCharacter(world, a), second = getNationCharacter(world, b);
    const commonEnemy = [...(wars.get(a) ?? [])].some((enemy) => wars.get(b)?.has(enemy));
    const cooperation = (first.cooperation + second.cooperation) / 2;
    const affinity = getIdeologicalAffinity(world, a, b);
    const outrage = Math.max(getPublicOutrage(world, a, b), getPublicOutrage(world, b, a));
    const treatyGoodwill = relation.treaties.reduce((sum, treaty) => sum +
      ({ alliance: 22, "non-aggression": 8, trade: 8, research: 8, dynastic: 14, cultural: 6, guarantee: 10, truce: 2 }[treaty.type]), 0);
    // Evidence of cooperation can overcome ideological friction. Personality alone cannot drift every pair to +100.
    const targetOpinion = clamp((cooperation - 0.5) * 45 + affinity * 30 + (relation.trust - 40) * 0.45 +
      treatyGoodwill + (commonEnemy ? 25 : 0) + (hegemonId ? (a === hegemonId || b === hegemonId ? -HEGEMON_FEAR_OPINION : HEGEMON_FEAR_OPINION) : 0) + (countWonders(nationA) + countWonders(nationB)) * WONDER_ADMIRATION_OPINION + getRulerRapport(world, nationA, nationB) - relation.grievance * 0.5 - outrage * 0.65, -100, 100);
    relation.opinion = clamp(relation.opinion + clamp((targetOpinion - relation.opinion) * 0.04, -2, 2), -100, 100);
    const distrust = Math.max(0, -affinity);
    const treatyTrust = relation.treaties.length ? 0.8 * (1 - distrust * 0.25) : 0.1 * (1 - distrust * 0.65);
    // Shared fighting builds trust even before a formal agreement is in place.
    const wartimeTrust = commonEnemy && !relation.crisis ? cooperation * 1.2 : 0;
    relation.trust = clamp(relation.trust + treatyTrust + wartimeTrust, 0, 100);
    // Cultural exchange speeds reconciliation after a bitter peace.
    const reconciliation = relation.treaties.some((treaty) => treaty.type === "cultural") ? 0.6 : 0;
    relation.grievance = Math.max(0, relation.grievance - 0.2 - reconciliation);
    // A royal marriage calms the tension between the two houses.
    const marriageCalm = relation.treaties.some((treaty) => treaty.type === "dynastic") ? 1 : 0;
    relation.tension = clamp(relation.tension + (first.aggression + second.aggression - 0.9) * 2 -
      (relation.opinion > 20 ? 1.5 : 0) - marriageCalm + relation.grievance * 0.03 + distrust * 0.35, 0, 100);
    if (relation.crisis) continue;
    if (a === player || b === player) continue;
    if (relation.opinion >= 55 && relation.trust >= requiredTreatyTrust("alliance", nationA, nationB, now)) {
      proposeTreaty(world, a, b, "alliance");
    } else if (cooperation > 0.6 && relation.opinion >= 20) proposeTreaty(world, a, b, "non-aggression");
    const otherCommitments = (wars.has(a) || rebuilding.has(a)) && (wars.has(b) || rebuilding.has(b));
    if ((commonEnemy || otherCommitments) && !areSubjectPartners(world, a, b) &&
      relation.treaties.some((treaty) => treaty.type === "truce" && treaty.negotiatedPeace && treaty.expiresAtSlowTick - now <= TRUCE_EXTENSION.negotiationWindowSlowTicks) &&
      !relation.treaties.some((treaty) => treaty.type === "alliance" || treaty.type === "non-aggression")) {
      if (!extendTruce(world, a, b)) extendTruce(world, b, a);
    }
    if (world.settings?.tradeEnabled && relation.opinion >= 10) proposeTreaty(world, a, b, "trade");
    // Monarchies that trust each other seal the bond with a royal marriage.
    if (relation.opinion >= 30) proposeTreaty(world, a, b, "dynastic");
    // Lesser powers pledge to defend one another against a hegemon.
    if (hegemonId && a !== hegemonId && b !== hegemonId && relation.opinion >= 30) proposeTreaty(world, a, b, "guarantee");
    // Former enemies with lingering resentment mend ties through cultural exchange.
    if (relation.opinion >= 15 && relation.grievance >= 5) proposeTreaty(world, a, b, "cultural");
    // Friendly nations that both run research programs pool their scientists.
    if (relation.opinion >= 25 && world.research?.byNationId.has(a) && world.research.byNationId.has(b)) proposeTreaty(world, a, b, "research");
  }
}

function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, value)); }
