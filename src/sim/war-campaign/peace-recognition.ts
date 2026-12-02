import type { NationId } from "../../worldgen/nation";
import type { MesoRegionId } from "../../worldgen/meso-region";
import type { PeaceTerms } from "../war-negotiations";
import type { WorldState } from "../world-state";
import { selectPeaceDistricts } from "../peace-borders";
import { getOwnerByMesoId } from "../world-cache";
import { getWarCampaign } from "./state";
import { getNationCharacter } from "../nation-character";
import { identityHash } from "../nation-identity";
import { getTerritorialValue } from "../territorial-value";
import { campaignCostLimitReached } from "./policy";

/** Request only occupied military goals that existing border rules can cede.
 * A foothold on another country's island is NOT automatically annexable. */
export function campaignRecognitionRegions(world: WorldState, nationId: NationId, opponentId: NationId): MesoRegionId[] {
  const campaign = getWarCampaign(world, nationId);
  const goal = campaign?.objectives.find((item) => item.opponentId === opponentId && item.kind === "limited-occupation");
  if (!goal) return [];
  const owners = getOwnerByMesoId(world);
  const held = [...world.occupation.mesoById].filter(([id, occupier]) => occupier === nationId && owners.get(id) === opponentId).map(([id]) => id);
  const heldSet = new Set(held);
  const occupied = goal.regionIds.filter((id) => heldSet.has(id));
  const extra = getGreedyExtraRegions(world, nationId, opponentId, held.filter((id) => !occupied.includes(id)), occupied.length);
  const wanted = [...occupied, ...extra];
  return selectPeaceDistricts(world, opponentId, nationId, wanted, wanted.length);
}

/** Share of occupied land beyond the opening goal that a victor insists on keeping, from 0 to 1.
 * Aggressive, war-hungry governments press for most of their conquests; weary or cautious ones settle near their goal.
 * A per-war hash adds variety so identical rulers still differ from conflict to conflict. */
export function getPeaceGreed(world: WorldState, nationId: NationId, opponentId: NationId): number {
  const nation = world.nations.find((item) => item.id === nationId);
  if (!nation) return 0;
  const character = getNationCharacter(world, nationId);
  const jitter = (identityHash(`${world.worldSeed ?? 0}:${nationId}:${opponentId}:greed`) % 100) / 100 - 0.5;
  const weariness = Math.max(0, 0.4 - nation.warCooperation);
  const greed = 0.25 + character.aggression * 0.6 - character.cooperation * 0.2 + jitter * 0.5 - weariness * 1.5;
  return Math.min(1, Math.max(0, greed));
}

/** The most valuable extra occupied districts, limited by greed, so conquests are not trimmed to a single province. */
function getGreedyExtraRegions(
  world: WorldState, nationId: NationId, opponentId: NationId, candidates: MesoRegionId[], goalCount: number,
): MesoRegionId[] {
  if (!candidates.length) return [];
  const count = Math.round(candidates.length * getPeaceGreed(world, nationId, opponentId));
  if (count <= 0) return [];
  const ranked = [...candidates].sort((a, b) => getTerritorialValue(world, opponentId, [b]) - getTerritorialValue(world, opponentId, [a]));
  return ranked.slice(0, Math.max(count, goalCount > 0 ? 0 : 1));
}

export function campaignCanHoldRecognition(world: WorldState, nationId: NationId): boolean {
  const campaign = getWarCampaign(world, nationId);
  return !!campaign && campaign.mode === "consolidate" && !campaignCostLimitReached(campaign.constraints);
}

export function campaignRecognitionWeapons(world: WorldState, nationId: NationId, opponentId: NationId): number {
  const goal = getWarCampaign(world, nationId)?.objectives.find((item) => item.opponentId === opponentId);
  if (!goal?.achieved || goal.political?.purpose !== "coercive-settlement") return 0;
  const stock = world.nations.find((nation) => nation.id === opponentId)?.resources.weapons ?? 0;
  return stock >= goal.political.weaponTarget ? goal.political.weaponTarget : 0;
}

/** The recipient evaluates the same transfer and payment in reverse. */
export function reciprocalRecognitionTerms(terms: PeaceTerms): PeaceTerms {
  return { ...terms, demandedRegionIds: terms.offeredRegionIds, offeredRegionIds: terms.demandedRegionIds,
    demandedWeapons: terms.offeredWeapons, offeredWeapons: terms.demandedWeapons };
}
