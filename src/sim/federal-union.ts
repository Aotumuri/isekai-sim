// Gives each federation a federal layer: member autonomy, a federal fund, a yearly federal council, accession and confederal drift.
import { getRelation } from "./diplomacy";
import { inheritIntegratedGovernment } from "./state-succession";
import { transferTerritories } from "./territory-transfer";
import { leaveFaction } from "./factions";
import { canJoinFaction, getNationFaction, joinFaction, type Faction } from "./factions";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { getNationName, identityHash } from "./nation-identity";
import type { NationRuntime } from "./nation-runtime";
import { recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import type { WorldState } from "./world-state";

/** Acts a federal council can pass. */
export type FederalAct = "centralise" | "devolve" | "invest" | "customs" | "court";

/** The federal layer of a federation, stored on its faction. */
export interface FederalState {
  /** Member self-rule from 0 (unitary-like) to 100 (loose confederation). */
  autonomy: number;
  /** Cash held by the federal government, filled by member levies. */
  fund: number;
  /** Number of federal acts passed so far. */
  actsPassed: number;
  /** True once the council has founded a customs union, doubling the common market. */
  customsUnion?: boolean;
  /** True once the council has founded a federal court, which settles disputes and curbs secession. */
  court?: boolean;
  /** Consecutive yearly reviews spent at near-zero autonomy. */
  unitaryYears?: number;
}

/** Autonomy a new federation starts with. */
export const INITIAL_AUTONOMY = 50;
/** Autonomy at or above which the union is a confederation. */
export const CONFEDERATION_AUTONOMY = 70;
/** Autonomy change of one centralising or devolving act. */
export const ACT_AUTONOMY_STEP = 12;
/** Cash the federal fund must hold to finance an investment act, and the cash it spends. */
export const INVESTMENT_COST = 60;
/** Autonomy at or under which a union drifts toward becoming a single state, and the years it must last. */
export const UNIFICATION_AUTONOMY = 14;
export const UNIFICATION_YEARS = 3;
/** Opinion the members need toward the leader to unify. */
export const UNIFICATION_MIN_OPINION = 60;
/** Secession chance (percentage points) a federal court removes. */
export const COURT_SECESSION_RELIEF = 8;
/** Largest federation that accession can grow. */
export const MAX_FEDERATION_SIZE = 6;
/** Yearly chance (percent) that an eligible outsider asks to accede. */
export const ACCESSION_PERCENT = 15;
/** Average opinion an outsider needs toward the members to accede. */
export const ACCESSION_MIN_OPINION = 35;
/** Cash the federal fund sends to a member at war each year. */
export const WAR_CHEST_CASH = 25;
/** Treasury cash below which a member pays no federal levy. */
export const LEVY_FLOOR = 60;
/** Unrest pressure added to a member each year while autonomy is crushed, and the autonomy under which it happens. */
export const CENTRALISM_UNREST = 4;
export const CENTRALISM_AUTONOMY = 30;

/**
 * Returns the federal layer of a federation, creating it for federations formed without one.
 *
 * @param faction A federated faction.
 * @returns The faction's federal state.
 */
export function getFederalState(faction: Faction): FederalState {
  return faction.federal ??= { autonomy: INITIAL_AUTONOMY, fund: 0, actsPassed: 0 };
}

/**
 * Tells whether the union is loose enough to count as a confederation.
 *
 * @param faction A federated faction.
 * @returns True when member autonomy is at the confederation threshold.
 */
export function isConfederation(faction: Faction): boolean {
  return getFederalState(faction).autonomy >= CONFEDERATION_AUTONOMY;
}

/**
 * Gives the name a federation carries at its current autonomy.
 *
 * @param world World that names the leader.
 * @param faction A federated faction.
 * @returns "<leader> Federation" or "<leader> Confederation".
 */
export function getFederalName(world: WorldState, faction: Faction): string {
  return `${getNationName(world, faction.leaderId, "short")} ${isConfederation(faction) ? "Confederation" : "Federation"}`;
}

/**
 * Collects a yearly levy from every member into the federal fund; centralised unions levy more.
 *
 * @param members Active members.
 * @param federal The federal layer.
 */
function collectLevy(members: NationRuntime[], federal: FederalState): void {
  const rate = 0.01 + ((100 - federal.autonomy) / 100) * 0.04;
  for (const member of members) {
    if (!member.treasury || member.treasury.balance <= LEVY_FLOOR) continue;
    const levy = Math.floor((member.treasury.balance - LEVY_FLOOR) * rate);
    member.treasury.balance -= levy;
    federal.fund += levy;
  }
}

/**
 * Chooses the act each member favours from its character and the current autonomy.
 *
 * @param world World that holds the characters.
 * @param member A member of the council.
 * @param federal The federal layer.
 * @returns The act the member votes for.
 */
function preferAct(world: WorldState, member: NationRuntime, federal: FederalState): FederalAct {
  const { cooperation } = getNationCharacter(world, member.id);
  const grievance = world.domesticUnrest?.byNationId.get(member.id)?.pressure ?? 0;
  if (!federal.court && grievance >= 25) return "court";
  if (!federal.customsUnion && cooperation >= 0.5) return "customs";
  if (federal.fund >= INVESTMENT_COST && cooperation >= 0.45 && federal.autonomy <= 60) return "invest";
  const unrest = world.domesticUnrest?.byNationId.get(member.id)?.pressure ?? 0;
  if (cooperation < 0.45 || unrest >= 40) return federal.autonomy >= 100 ? "invest" : "devolve";
  return federal.autonomy <= 0 ? "invest" : "centralise";
}

/**
 * Holds the yearly federal council: members vote and the plurality act is passed.
 *
 * @param world World to update.
 * @param faction A federated faction.
 * @param members Active members.
 */
function holdFederalCouncil(world: WorldState, faction: Faction, members: NationRuntime[]): void {
  const federal = getFederalState(faction);
  const votes = new Map<FederalAct, NationRuntime[]>();
  for (const member of members) {
    const act = preferAct(world, member, federal);
    votes.set(act, [...(votes.get(act) ?? []), member]);
  }
  // The act with most votes wins; ties are broken by a seeded roll so the order of members never decides.
  const ranked = [...votes.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const top = ranked.filter(([, voters]) => voters.length === ranked[0]![1].length);
  const [act, voters] = top[identityHash(`${world.worldSeed ?? 0}:${faction.id}:council:${world.time.slowTick}`) % top.length]!;
  const dissenters = members.filter((member) => !voters.includes(member));
  if (act === "invest" && federal.fund < INVESTMENT_COST) return;
  if (act === "centralise") federal.autonomy = Math.max(0, federal.autonomy - ACT_AUTONOMY_STEP);
  if (act === "devolve") federal.autonomy = Math.min(100, federal.autonomy + ACT_AUTONOMY_STEP);
  if (act === "customs") federal.customsUnion = true;
  if (act === "court") {
    federal.court = true;
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) getRelation(world, members[i]!.id, members[j]!.id).grievance = 0;
  }
  if (act === "invest") {
    const share = Math.floor(INVESTMENT_COST / members.length);
    federal.fund -= share * members.length;
    for (const member of members) {
      if (member.treasury) member.treasury.balance += share;
      const unrest = world.domesticUnrest?.byNationId.get(member.id);
      if (unrest) unrest.pressure = Math.max(0, unrest.pressure - 5);
    }
  } else if (act !== "customs" && act !== "court") {
    // The losing side of a constitutional vote resents the result.
    for (const member of dissenters) {
      const unrest = world.domesticUnrest?.byNationId.get(member.id);
      if (unrest) unrest.pressure = Math.min(100, unrest.pressure + 6);
    }
  }
  federal.actsPassed += 1;
  recordSimulationEvent(world, { category: "politics", nationIds: voters.map((member) => member.id),
    message: `Federal act: ${faction.name} passes ${act} by ${voters.length} votes to ${dissenters.length}.` });
}

/**
 * Renames the union when autonomy has moved it across the confederation line.
 *
 * @param world World to update.
 * @param faction A federated faction.
 */
function reviewConfederalStatus(world: WorldState, faction: Faction): void {
  const toConfederation = isConfederation(faction);
  const suffix = toConfederation ? "Confederation" : "Federation";
  if (faction.name.endsWith(` ${suffix}`)) return;
  const name = faction.name.replace(/ (Federation|Confederation)$/, ` ${suffix}`);
  if (name === faction.name) return;
  faction.name = name;
  recordSimulationEvent(world, { category: "politics", nationIds: [...faction.memberIds],
    message: `Federal reform: ${name} is now a ${toConfederation ? "confederation" : "federation"} of ${faction.memberIds.length} states.` });
}

/**
 * Lets one friendly outsider ask to accede, growing the federation.
 *
 * @param world World to update.
 * @param faction A federated faction.
 */
function considerAccession(world: WorldState, faction: Faction): void {
  if (faction.memberIds.length >= MAX_FEDERATION_SIZE) return;
  const candidates = world.nations.filter((nation) => isNationActive(nation) && !getNationFaction(world, nation.id) &&
    !getSubjectOverlord(world, nation.id) && getNationCharacter(world, nation.id).cooperation >= 0.5 && canJoinFaction(world, nation.id, faction))
    .map((nation) => ({ nation, opinion: faction.memberIds.reduce((sum, id) => sum + getRelation(world, nation.id, id).opinion, 0) / faction.memberIds.length }))
    .filter((entry) => entry.opinion >= ACCESSION_MIN_OPINION)
    .sort((a, b) => b.opinion - a.opinion || a.nation.id.localeCompare(b.nation.id));
  const best = candidates[0];
  if (!best || identityHash(`${world.worldSeed ?? 0}:${faction.id}:accede:${world.time.slowTick}`) % 100 >= ACCESSION_PERCENT) return;
  if (!joinFaction(world, best.nation.id, faction.id)) return;
  recordSimulationEvent(world, { category: "politics", nationIds: [best.nation.id, ...faction.memberIds.filter((id) => id !== best.nation.id)],
    message: `Federal accession: ${best.nation.id} accedes to ${faction.name}.` });
}

/**
 * Pays a war chest from the federal fund to every member state that is at war.
 *
 * @param world World to update.
 * @param faction A federated faction.
 * @param members Active members.
 */
function mobilizeFederalArmy(world: WorldState, faction: Faction, members: NationRuntime[]): void {
  const federal = getFederalState(faction);
  for (const member of members) {
    if (federal.fund < WAR_CHEST_CASH || !member.treasury) continue;
    if (!world.wars.some((war) => war.nationAId === member.id || war.nationBId === member.id)) continue;
    federal.fund -= WAR_CHEST_CASH;
    member.treasury.balance += WAR_CHEST_CASH;
    recordSimulationEvent(world, { category: "politics", nationIds: [member.id],
      message: `Federal mobilization: ${faction.name} funds the war effort of ${member.id}.` });
  }
}

/**
 * Merges the smallest member into the leader once the union has been unitary for years, ending its statehood.
 *
 * @param world World to update.
 * @param faction A federated faction.
 * @param members Active members.
 * @returns True when a member was absorbed.
 */
function considerUnification(world: WorldState, faction: Faction, members: NationRuntime[]): boolean {
  const federal = getFederalState(faction);
  federal.unitaryYears = federal.autonomy <= UNIFICATION_AUTONOMY ? (federal.unitaryYears ?? 0) + 1 : 0;
  if (federal.unitaryYears < UNIFICATION_YEARS || members.length < 2) return false;
  const leader = members.find((member) => member.id === faction.leaderId);
  if (!leader) return false;
  const others = members.filter((member) => member !== leader && getRelation(world, leader.id, member.id).opinion >= UNIFICATION_MIN_OPINION &&
    !world.wars.some((war) => war.nationAId === member.id || war.nationBId === member.id))
    .sort((a, b) => a.macroRegionIds.length - b.macroRegionIds.length || a.id.localeCompare(b.id));
  const absorbed = others[0];
  if (!absorbed || world.wars.some((war) => war.nationAId === leader.id || war.nationBId === leader.id)) return false;
  const districts = world.macroRegions.filter(({ nationId }) => nationId === absorbed.id).flatMap(({ mesoRegionIds }) => mesoRegionIds);
  if (!transferTerritories(world, [{ from: absorbed.id, to: leader.id, regionIds: districts }], "unification")) return false;
  if (absorbed.treasury && leader.treasury) { leader.treasury.balance += absorbed.treasury.balance; absorbed.treasury.balance = 0; }
  inheritIntegratedGovernment(world, absorbed, leader);
  leaveFaction(world, absorbed.id, "unification");
  recordSimulationEvent(world, { category: "politics", nationIds: [leader.id, absorbed.id],
    message: `Federal unification: ${leader.id} absorbs ${absorbed.id} into a single state.` });
  federal.unitaryYears = 0;
  if (faction.memberIds.length < 2) {
    const name = faction.name;
    dissolveFederalUnion(world, faction);
    delete faction.federalSince;
    recordSimulationEvent(world, { category: "politics", nationIds: [...faction.memberIds],
      message: `Federation dissolved: ${name} no longer has enough members.` });
  }
  return true;
}

/**
 * Runs the yearly federal layer: levy, council, accession, resentment of centralism and confederal drift.
 *
 * @param world World to update.
 * @param faction A federated faction.
 * @param members Active members.
 */
export function updateFederalUnion(world: WorldState, faction: Faction, members: NationRuntime[]): void {
  const federal = getFederalState(faction);
  collectLevy(members, federal);
  mobilizeFederalArmy(world, faction, members);
  if (members.length >= 2) holdFederalCouncil(world, faction, members);
  if (federal.autonomy <= CENTRALISM_AUTONOMY) for (const member of members) {
    const unrest = world.domesticUnrest?.byNationId.get(member.id);
    if (unrest) unrest.pressure = Math.min(100, unrest.pressure + CENTRALISM_UNREST);
  }
  if (considerUnification(world, faction, members)) return;
  considerAccession(world, faction);
  reviewConfederalStatus(world, faction);
}

/**
 * Shares the federal fund among the survivors when the federation dissolves into its members.
 *
 * @param world World that holds the survivors.
 * @param faction The dissolving faction.
 */
export function dissolveFederalUnion(world: WorldState, faction: Faction): void {
  const federal = faction.federal;
  if (!federal) return;
  const heirs = faction.memberIds.map((id) => world.nations.find((nation) => nation.id === id)).filter((nation): nation is NationRuntime => !!nation?.treasury);
  if (heirs.length && federal.fund > 0) {
    const share = Math.floor(federal.fund / heirs.length);
    for (const heir of heirs) heir.treasury!.balance += share;
  }
  delete faction.federal;
}
