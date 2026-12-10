// Border markets: friendly neighbours open a market on their frontier that enriches both and warms their opinion of each other every year.
import { createPlaceName } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs, getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A market between two neighbours, kept in the district of the first nation. */
export interface BorderMarket {
  nationAId: NationId;
  nationBId: NationId;
  districtId: MesoRegionId;
}

/** Opinion from which a pair opens a market, tension above which it shuts, yearly chance (percent) of opening and most markets in the world. */
export const MARKET_MIN_OPINION = 8;
export const MARKET_MAX_TENSION = 25;
export const MARKET_PERCENT = 12;
export const MAX_MARKETS = 12;

/** Cash each partner earns and opinion each gains per year. */
export const MARKET_REVENUE = 2;
export const MARKET_OPINION_GAIN = 1;

/**
 * Once a year runs the standing markets, closes broken ones and opens new ones between friendly neighbours.
 *
 * @param world World to update.
 */
export function updateBorderMarkets(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.marketYear === year) return;
  world.marketYear = year;
  const markets = world.borderMarkets ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  const find = (id: NationId) => world.nations.find((nation) => nation.id === id);
  const fighting = (a: NationId, b: NationId) => world.wars.some((war) => (war.nationAId === a && war.nationBId === b) || (war.nationAId === b && war.nationBId === a));
  for (const market of [...markets]) {
    const a = find(market.nationAId), b = find(market.nationBId);
    const relation = getRelation(world, market.nationAId, market.nationBId);
    if (!a || !b || !isNationActive(a) || !isNationActive(b) || owners.get(market.districtId) !== market.nationAId || fighting(a.id, b.id) || relation.tension > MARKET_MAX_TENSION * 2) {
      markets.splice(markets.indexOf(market), 1);
      continue;
    }
    if (a.treasury) a.treasury.balance += MARKET_REVENUE;
    if (b.treasury) b.treasury.balance += MARKET_REVENUE;
    relation.opinion += MARKET_OPINION_GAIN;
  }
  if (markets.length >= MAX_MARKETS) return;
  for (const [aId, bId] of getAdjacentNationPairs(world)) {
    if (markets.some((m) => (m.nationAId === aId && m.nationBId === bId) || (m.nationAId === bId && m.nationBId === aId))) continue;
    const a = find(aId), b = find(bId);
    if (!a || !b || !isNationActive(a) || !isNationActive(b) || fighting(aId, bId)) continue;
    const relation = getRelation(world, aId, bId);
    if (relation.opinion < MARKET_MIN_OPINION || relation.tension > MARKET_MAX_TENSION || identityHash(`${seed}:market:${aId}:${bId}:${year}`) % 100 >= MARKET_PERCENT) continue;
    const sites = [...owners].filter(([id, owner]) => owner === aId && !world.occupation.mesoById.has(id) && regions.get(id)?.neighbors.some((next) => owners.get(next.id) === bId)).map(([id]) => id).sort();
    if (!sites.length) continue;
    const districtId = sites[identityHash(`${seed}:market-site:${aId}:${bId}:${year}`) % sites.length]!;
    markets.push({ nationAId: aId, nationBId: bId, districtId });
    world.marketCount = (world.marketCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "trade", nationIds: [aId, bId],
      message: `Border market: ${getNationName(world, aId)} and ${getNationName(world, bId)} open a market at ${createPlaceName(world, districtId)}.` });
    if (markets.length >= MAX_MARKETS) break;
  }
}
