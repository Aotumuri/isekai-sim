// Turns chains of customs unions into trade leagues that share a yearly dividend, like a hanse of free trading states.
import type { NationId } from "../worldgen/nation";
import { getCommerceState } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordSimulationEvent } from "./simulation-settings";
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
/** Fewest members of a league. */
export const LEAGUE_MIN_MEMBERS = 3;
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
 * Groups nations into connected components of the customs-union graph.
 *
 * @param world World that holds the unions.
 * @returns Member lists of at least {@link LEAGUE_MIN_MEMBERS} active nations, sorted by id.
 */
function findUnionComponents(world: WorldState): NationId[][] {
  const active = new Set(world.nations.filter(isNationActive).map((nation) => nation.id));
  const links = new Map<NationId, Set<NationId>>();
  for (const key of getCommerceState(world).customsUnions) {
    const [a, b] = key.split("|") as [NationId, NationId];
    if (!active.has(a) || !active.has(b)) continue;
    links.set(a, (links.get(a) ?? new Set()).add(b));
    links.set(b, (links.get(b) ?? new Set()).add(a));
  }
  const seen = new Set<NationId>(), components: NationId[][] = [];
  for (const start of [...links.keys()].sort()) {
    if (seen.has(start)) continue;
    const component = [start]; seen.add(start);
    for (let index = 0; index < component.length; index += 1) for (const next of [...links.get(component[index]!)!].sort()) {
      if (!seen.has(next)) { seen.add(next); component.push(next); }
    }
    if (component.length >= LEAGUE_MIN_MEMBERS) components.push(component.sort());
  }
  return components;
}

/**
 * Reviews trade leagues once a year: chains of customs unions found leagues, members share a dividend and broken chains dissolve them.
 *
 * @param world World to update.
 */
export function updateTradeLeagues(world: WorldState): void {
  if (world.time.slowTick === 0 || world.time.slowTick % LEAGUE_REVIEW_INTERVAL !== LEAGUE_REVIEW_OFFSET || !world.commerce) return;
  const leagues = getTradeLeagues(world);
  const components = findUnionComponents(world);
  // Leagues that now share one chain are merged into the oldest, so a chain never has two leagues.
  for (const component of components) {
    const sharing = leagues.filter((league) => league.memberIds.some((id) => component.includes(id)));
    for (const duplicate of sharing.slice(1)) leagues.splice(leagues.indexOf(duplicate), 1);
  }
  for (const league of [...leagues]) {
    const match = components.find((component) => component.some((id) => league.memberIds.includes(id)));
    if (!match) {
      leagues.splice(leagues.indexOf(league), 1);
      recordSimulationEvent(world, { category: "politics", nationIds: [...league.memberIds],
        message: `Trade league dissolved: ${league.name} no longer has enough linked members.` });
      continue;
    }
    league.memberIds = match;
  }
  for (const component of components) {
    if (leagues.some((league) => league.memberIds.some((id) => component.includes(id)))) continue;
    const lead = component[0]!;
    const league: TradeLeague = { id: `league-${world.time.slowTick}-${lead}`, name: `${getNationName(world, lead, "short")} League`, memberIds: component, foundedSlowTick: world.time.slowTick };
    leagues.push(league);
    recordSimulationEvent(world, { category: "politics", nationIds: [...component],
      message: `Trade league founded: ${league.name} links ${component.length} trading nations.` });
  }
  for (const league of leagues) {
    const members = league.memberIds.map((id) => world.nations.find((nation) => nation.id === id)!).filter(Boolean);
    const dividend = Math.min(LEAGUE_DIVIDEND_CAP, LEAGUE_DIVIDEND * (members.length - 1));
    for (const member of members) if (member.treasury) member.treasury.balance += dividend;
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
      const relation = getRelation(world, members[i]!.id, members[j]!.id);
      relation.opinion = Math.min(100, relation.opinion + LEAGUE_SOLIDARITY);
    }
  }
}
