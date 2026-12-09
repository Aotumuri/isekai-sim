// Turns chains of customs unions into trade leagues that share a yearly dividend, like a hanse of free trading states.
import type { NationId } from "../worldgen/nation";
import { getCommerceState } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
import { identityHash } from "./nation-identity";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/** A league of nations linked by customs unions. */
export interface TradeLeague {
  id: string;
  name: string;
  memberIds: NationId[];
  foundedSlowTick: number;
}

/** Slow ticks between league reviews and the offset within the year. */
export const LEAGUE_REVIEW_INTERVAL = 36;
export const LEAGUE_REVIEW_OFFSET = 27;
/** Fewest and most members of a league. */
export const LEAGUE_MIN_MEMBERS = 3;
export const LEAGUE_MAX_MEMBERS = 6;
/** Yearly chance (percent) that two bordering leagues fight a trade war, the cash the winner takes per loser member and the opinion bordering members lose. */
export const TRADE_WAR_PERCENT = 8;
export const TRADE_WAR_LOOT = 5;
export const LEAGUE_RIVALRY_OPINION = 1;
/** Yearly dividend per other member, its cap per member, and the opinion members gain of each other. */
export const LEAGUE_DIVIDEND = 3;
export const LEAGUE_DIVIDEND_CAP = 12;
export const LEAGUE_SOLIDARITY = 1;

/**
 * Lists the trade leagues of the world.
 *
 * @param world World to read.
 * @returns Leagues, possibly empty.
 */
export function getTradeLeagues(world: WorldState): TradeLeague[] {
  return world.tradeLeagues ??= [];
}

/**
 * Builds the customs-union graph between active nations.
 *
 * @param world World that holds the unions.
 * @returns Neighbour sets keyed by nation id.
 */
function buildUnionGraph(world: WorldState): Map<NationId, Set<NationId>> {
  const active = new Set(world.nations.filter(isNationActive).map((nation) => nation.id));
  const links = new Map<NationId, Set<NationId>>();
  for (const key of getCommerceState(world).customsUnions) {
    const [a, b] = key.split("|") as [NationId, NationId];
    if (!active.has(a) || !active.has(b)) continue;
    links.set(a, (links.get(a) ?? new Set()).add(b));
    links.set(b, (links.get(b) ?? new Set()).add(a));
  }
  return links;
}

/**
 * Drops members that lost every union with the league and dissolves leagues that fall below the minimum.
 *
 * @param world World to update.
 * @param links Customs-union graph.
 */
function pruneLeagues(world: WorldState, links: Map<NationId, Set<NationId>>): void {
  const leagues = getTradeLeagues(world);
  for (const league of [...leagues]) {
    league.memberIds = league.memberIds.filter((id) => [...(links.get(id) ?? [])].some((other) => league.memberIds.includes(other)));
    if (league.memberIds.length >= LEAGUE_MIN_MEMBERS) continue;
    leagues.splice(leagues.indexOf(league), 1);
    recordSimulationEvent(world, { category: "politics", nationIds: [...league.memberIds],
      message: `Trade league dissolved: ${league.name} no longer has enough linked members.` });
  }
}

/**
 * Lets leagues below the size cap admit the free nation most linked to them.
 *
 * @param world World to update.
 * @param links Customs-union graph.
 */
function growLeagues(world: WorldState, links: Map<NationId, Set<NationId>>): void {
  const leagues = getTradeLeagues(world);
  for (const league of leagues) while (league.memberIds.length < LEAGUE_MAX_MEMBERS) {
    const taken = new Set(leagues.flatMap((item) => item.memberIds));
    const candidates = [...links.keys()].filter((id) => !taken.has(id))
      .map((id) => ({ id, ties: [...links.get(id)!].filter((other) => league.memberIds.includes(other)).length }))
      .filter((entry) => entry.ties > 0).sort((a, b) => b.ties - a.ties || a.id.localeCompare(b.id));
    if (!candidates[0]) break;
    league.memberIds = [...league.memberIds, candidates[0].id].sort();
  }
}

/**
 * Founds new leagues from chains of customs unions among nations that belong to no league, up to the size cap.
 *
 * @param world World to update.
 * @param links Customs-union graph.
 */
function foundLeagues(world: WorldState, links: Map<NationId, Set<NationId>>): void {
  const leagues = getTradeLeagues(world);
  const taken = new Set(leagues.flatMap((league) => league.memberIds));
  for (const start of [...links.keys()].sort()) {
    if (taken.has(start)) continue;
    const members = [start]; taken.add(start);
    for (let index = 0; index < members.length && members.length < LEAGUE_MAX_MEMBERS; index += 1) {
      for (const next of [...links.get(members[index]!)!].sort()) {
        if (members.length >= LEAGUE_MAX_MEMBERS) break;
        if (!taken.has(next)) { taken.add(next); members.push(next); }
      }
    }
    if (members.length < LEAGUE_MIN_MEMBERS) { for (const id of members) taken.delete(id); continue; }
    const league: TradeLeague = { id: `league-${world.time.slowTick}-${start}`, name: `${getNationName(world, start, "short")} League`, memberIds: members.sort(), foundedSlowTick: world.time.slowTick };
    leagues.push(league);
    recordSimulationEvent(world, { category: "politics", nationIds: [...members],
      message: `Trade league founded: ${league.name} links ${members.length} trading nations.` });
  }
}

/**
 * Lets leagues whose members border each other squabble, and sometimes fight a trade war the richer league wins.
 *
 * @param world World to update.
 */
function updateLeagueRivalry(world: WorldState): void {
  const leagues = getTradeLeagues(world);
  const leagueOf = new Map<NationId, TradeLeague>();
  for (const league of leagues) for (const id of league.memberIds) leagueOf.set(id, league);
  const rivals = new Map<string, [TradeLeague, TradeLeague]>();
  for (const [a, b] of getAdjacentNationPairs(world)) {
    const first = leagueOf.get(a), second = leagueOf.get(b);
    if (!first || !second || first === second) continue;
    const relation = getRelation(world, a, b);
    relation.opinion = Math.max(-100, relation.opinion - LEAGUE_RIVALRY_OPINION);
    rivals.set([first.id, second.id].sort().join("|"), [first, second]);
  }
  const wealth = (league: TradeLeague) => league.memberIds.reduce((sum, id) => sum + (world.nations.find((nation) => nation.id === id)?.treasury?.balance ?? 0), 0);
  for (const [key, [first, second]] of [...rivals].sort(([x], [y]) => x.localeCompare(y))) {
    if (identityHash(`${world.worldSeed ?? 0}:${key}:tradewar:${world.time.slowTick}`) % 100 >= TRADE_WAR_PERCENT) continue;
    const [winner, loser] = wealth(first) >= wealth(second) ? [first, second] : [second, first];
    for (const id of loser.memberIds) {
      const nation = world.nations.find((item) => item.id === id);
      if (!nation?.treasury) continue;
      const taken = Math.min(TRADE_WAR_LOOT, nation.treasury.balance);
      nation.treasury.balance -= taken;
      for (const winnerId of winner.memberIds) { const treasury = world.nations.find((item) => item.id === winnerId)?.treasury; if (treasury) treasury.balance += taken / winner.memberIds.length; }
    }
    recordSimulationEvent(world, { category: "politics", nationIds: [...winner.memberIds.slice(0, 1), ...loser.memberIds.slice(0, 1)],
      message: `Trade war: ${winner.name} undercuts ${loser.name}.` });
  }
}

/**
 * Reviews trade leagues once a year: chains of customs unions found leagues of up to six members, members share a dividend and bordering leagues rival each other.
 *
 * @param world World to update.
 */
export function updateTradeLeagues(world: WorldState): void {
  if (world.time.slowTick === 0 || world.time.slowTick % LEAGUE_REVIEW_INTERVAL !== LEAGUE_REVIEW_OFFSET || !world.commerce) return;
  const links = buildUnionGraph(world);
  pruneLeagues(world, links);
  growLeagues(world, links);
  foundLeagues(world, links);
  for (const league of getTradeLeagues(world)) {
    const members = league.memberIds.map((id) => world.nations.find((nation) => nation.id === id)!).filter(Boolean);
    const dividend = Math.min(LEAGUE_DIVIDEND_CAP, LEAGUE_DIVIDEND * (members.length - 1));
    for (const member of members) if (member.treasury) member.treasury.balance += dividend;
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
      const relation = getRelation(world, members[i]!.id, members[j]!.id);
      relation.opinion = Math.min(100, relation.opinion + LEAGUE_SOLIDARITY);
    }
  }
  updateLeagueRivalry(world);
}
