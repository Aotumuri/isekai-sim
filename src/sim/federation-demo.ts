// Development scenario helper: federates neighbouring nations so federal map lines and headlines can be checked quickly.
import { getFactionState, type Faction } from "./factions";
import { getFederalState } from "./federal-union";
import { getNationIdeology, getNationName } from "./nation-identity";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/**
 * Forms one federation from the first pair of neighbouring nations.
 *
 * @param world World to update.
 */
export function seedFederationDemo(world: WorldState): void {
  const pair = getAdjacentNationPairs(world)[0];
  if (!pair) return;
  const [a, b] = pair;
  const state = getFactionState(world);
  const faction: Faction = { id: "faction-demo", name: `${getNationName(world, a, "short")} Federation`, founderId: a, leaderId: a, memberIds: [a, b],
    charter: { allowedIdeologyIds: [...new Set([getNationIdeology(world, a).id, getNationIdeology(world, b).id])], defensiveObligation: "mandatory", offensiveObligation: "none", considerPersonality: false },
    createdAtSlowTick: world.time.slowTick, federalSince: world.time.slowTick };
  getFederalState(faction);
  state.factions.push(faction);
  state.factionByNationId.set(a, faction);
  state.factionByNationId.set(b, faction);
  state.version += 1;
}
