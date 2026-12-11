import type { TerritorialClaimObjective } from "./territorial-claim-objective";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { CampaignOpeningIntent } from "./war-campaign/opening-intent";
import type { NationId } from "../worldgen/nation";
import type { MacroRegionId } from "../worldgen/macro-region";

export type WarId = string & { __brand: "WarId" };

export interface WarState {
  openingAggressorIdeologyId?: string;
  campaignIntent?: CampaignOpeningIntent;
  claimObjective?: TerritorialClaimObjective;
  cause?: "player-declaration" | "diplomatic-crisis" | "defensive-alliance" | "faction-obligation" | "allied-request" | "subject-uprising" | "revanche" | "succession" | "colonial-independence" | "trade-dispute" | "holy-war";
  /** How many alliance calls separate this war from the original quarrel; 0 or unset for an original war. */
  callDepth?: number;
  /** Root war of the call chain this war was joined for; the joined war ends with it. */
  parentWarId?: WarId;
  /** True when the war was joined through a call between nations that share no land border. */
  nominal?: boolean;
  ultimatumRegionIds?: MesoRegionId[];
  uprisingProvinces?: MacroRegionId[];
  id: WarId;
  nationAId: NationId;
  nationBId: NationId;
  aggressorId: NationId;
  defenderId: NationId;
  startedAtFastTick: number;
  isTest: boolean;
  contributionByNationId: Map<NationId, number>;
  exhaustionByNationId?: Map<NationId, { fatigue: number; countedCasualties: number }>;
}

export type WarAdjacency = Map<NationId, Set<NationId>>;

export function createWarId(index: number): WarId {
  return `war-${index}` as WarId;
}

export function normalizeWarPair(
  nationAId: NationId,
  nationBId: NationId,
): [NationId, NationId] {
  return nationAId < nationBId ? [nationAId, nationBId] : [nationBId, nationAId];
}

export function declareWar(
  wars: WarState[],
  aggressorId: NationId,
  defenderId: NationId,
  startedAtFastTick: number,
  isTest = false,
): WarState | null {
  if (aggressorId === defenderId) {
    return null;
  }

  const [normalizedA, normalizedB] = normalizeWarPair(aggressorId, defenderId);
  for (const war of wars) {
    if (war.nationAId === normalizedA && war.nationBId === normalizedB) {
      return null;
    }
  }

  const war: WarState = {
    id: createWarId(wars.reduce((next, war) => Math.max(next, Number(war.id.slice(4)) + 1 || 0), 0)),
    nationAId: normalizedA,
    nationBId: normalizedB,
    aggressorId,
    defenderId,
    startedAtFastTick,
    isTest,
    contributionByNationId: new Map([
      [normalizedA, 0],
      [normalizedB, 0],
    ]),
  };
  wars.push(war);
  return war;
}

export function buildWarAdjacency(wars: WarState[]): WarAdjacency {
  const adjacency: WarAdjacency = new Map();
  for (const war of wars) {
    const listA = adjacency.get(war.nationAId);
    if (listA) {
      listA.add(war.nationBId);
    } else {
      adjacency.set(war.nationAId, new Set([war.nationBId]));
    }

    const listB = adjacency.get(war.nationBId);
    if (listB) {
      listB.add(war.nationAId);
    } else {
      adjacency.set(war.nationBId, new Set([war.nationAId]));
    }
  }
  return adjacency;
}

export function isAtWar(
  nationAId: NationId,
  nationBId: NationId,
  adjacency: WarAdjacency,
): boolean {
  if (nationAId === nationBId) {
    return false;
  }
  const list = adjacency.get(nationAId);
  return list ? list.has(nationBId) : false;
}

export function findWar(
  wars: WarState[],
  nationAId: NationId,
  nationBId: NationId,
): WarState | null {
  if (nationAId === nationBId) {
    return null;
  }
  const [normalizedA, normalizedB] = normalizeWarPair(nationAId, nationBId);
  for (const war of wars) {
    if (war.nationAId === normalizedA && war.nationBId === normalizedB) {
      return war;
    }
  }
  return null;
}

/** Contributions record the manpower inflicted on the other side in battle. */
export function getWarCasualties(war: WarState, nation: NationId): number {
  if (nation === war.nationAId) return war.contributionByNationId.get(war.nationBId) ?? 0;
  if (nation === war.nationBId) return war.contributionByNationId.get(war.nationAId) ?? 0;
  return 0;
}

export function addWarContribution(
  wars: WarState[],
  contributorId: NationId,
  opponentId: NationId,
  amount: number,
): void {
  if (amount <= 0) {
    return;
  }
  const war = findWar(wars, contributorId, opponentId);
  if (!war) {
    return;
  }
  const current = war.contributionByNationId.get(contributorId) ?? 0;
  war.contributionByNationId.set(contributorId, current + amount);
}
