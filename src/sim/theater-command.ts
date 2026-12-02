import { WORLD_BALANCE } from "../data/balance";
import { CAMPAIGN_URGENCY_DAYS, getCampaignDeadlineDays } from "./campaign-deadline";
import type { OffensiveOperation } from "./offensive-operations";
import { FAST_TICKS_PER_SLOW_TICK } from "./time";
import { identityHash } from "./nation-identity";
import { getWarCampaign } from "./war-campaign/state";
import type { WorldState } from "./world-state";

export interface TheaterCommander {
  readonly id: string;
  readonly appointment: number;
  readonly appointedAtTick: number;
  readonly appointingIdeologyId?: string;
  readonly preference: "deliberate" | "prompt";
}

export interface TheaterLaunchDecision {
  readonly commanderId: string;
  readonly preference: TheaterCommander["preference"];
  readonly evaluatedAtTick: number;
  readonly readiness: number;
  readonly preferredReadiness: number;
  readonly outcome: "wait-for-assembly" | "proceed";
}

/** Readiness a deliberate commander asks for above the ordinary staging requirement. */
const DELIBERATE_READINESS_MARGIN = 0.25;
/** Readiness a prompt commander forgoes below the ordinary staging requirement. */
const PROMPT_READINESS_DISCOUNT = 0.15;

/**
 * Returns the commander who judges this operation, appointing one when needed.
 * Only ordinary operations against the nation's primary opponent are a commander's to judge.
 */
function findJudgingCommander(
  world: WorldState, operation: OffensiveOperation, preparationTicks: number,
): TheaterCommander | undefined {
  const { nationId, enemyNationId } = operation;
  if (getWarCampaign(world, nationId)?.primaryOpponentId !== enemyNationId) return;
  const settings = WORLD_BALANCE.war.landFront.offensiveOperation;
  if (operation.isMajorOffensive || operation.supplyReliefPlanId || operation.supplyCutoffObjective ||
      operation.pocketClosureObjective || operation.pocketReductionObjective ||
      preparationTicks < settings.minimumPreparationTicks ||
      preparationTicks + FAST_TICKS_PER_SLOW_TICK > settings.preparationTimeoutTicks ||
      getCampaignDeadlineDays(world, nationId, enemyNationId) <= CAMPAIGN_URGENCY_DAYS) return;
  return getTheaterCommander(world, nationId);
}

/**
 * Returns the nation's current theater commander, appointing a successor when the governing
 * ideology has changed. Undefined for the player's manually run nation.
 *
 * Args:
 *   world: The simulated world.
 *   nationId: The nation whose commander is wanted.
 */
export function getTheaterCommander(world: WorldState, nationId: OffensiveOperation["nationId"]): TheaterCommander | undefined {
  const player = world.playerNation;
  if (player?.nationId === nationId && (!player.automaticGovernment || player.commandMode !== "automatic")) return;
  const nation = world.nations.find((item) => item.id === nationId);
  if (!nation) return;
  const appointingIdeologyId = nation.politics?.governingIdeologyId ?? nation.ideologyId;
  let commander = nation.theaterCommander;
  if (!commander || commander.appointingIdeologyId !== appointingIdeologyId) {
    const appointment = (commander?.appointment ?? 0) + 1;
    const id = `${nationId}:theater:${appointment}`;
    const seed = identityHash(`${world.worldSeed ?? 0}:${id}`);
    commander = nation.theaterCommander = {
      id, appointment, appointedAtTick: world.time.fastTick, appointingIdeologyId,
      preference: seed % 2 === 0 ? "deliberate" : "prompt",
    };
  }
  return commander;
}

/** Shift in the surviving-force ratio at which a cautious or aggressive commander breaks off an offensive. */
const BREAK_OFF_RATIO_SHIFT = 0.12;

/**
 * Fraction of its initial force an operation must keep before its commander calls it off.
 * Deliberate commanders preserve their army and break off sooner; prompt commanders press on.
 *
 * Args:
 *   world: The simulated world.
 *   operation: The operation under review.
 *   baseRatio: The ordinary break-off ratio.
 */
export function getTheaterBreakOffRatio(world: WorldState, operation: OffensiveOperation, baseRatio: number): number {
  const commander = getTheaterCommander(world, operation.nationId);
  if (!commander) return baseRatio;
  return commander.preference === "deliberate" ? baseRatio + BREAK_OFF_RATIO_SHIFT : baseRatio - BREAK_OFF_RATIO_SHIFT;
}

/** Readiness this commander wants before launching, given the ordinary requirement. */
function getPreferredReadiness(commander: TheaterCommander, minimumReadiness: number): number {
  return commander.preference === "deliberate"
    ? Math.min(1, minimumReadiness + DELIBERATE_READINESS_MARGIN)
    : Math.max(0, minimumReadiness - PROMPT_READINESS_DISCOUNT);
}

/**
 * Staging requirement an operation must meet before its launch is considered.
 * A prompt commander accepts a thinner assembly than the ordinary requirement.
 *
 * Args:
 *   world: The simulated world.
 *   operation: The preparing operation.
 *   preparationTicks: Ticks spent preparing so far.
 *   requiredCompletion: The ordinary staging requirement.
 */
export function getTheaterStagingRequirement(
  world: WorldState, operation: OffensiveOperation, preparationTicks: number, requiredCompletion: number,
): number {
  if (operation.theaterLaunchDecision) return requiredCompletion;
  const commander = findJudgingCommander(world, operation, preparationTicks);
  return commander?.preference === "prompt" ? getPreferredReadiness(commander, requiredCompletion) : requiredCompletion;
}

/** Called when an ordinary operation has otherwise met its launch gate. */
export function decideTheaterLaunch(
  world: WorldState, operation: OffensiveOperation, preparationTicks: number, readiness: number, minimumReadiness: number,
): TheaterLaunchDecision | undefined {
  if (operation.theaterLaunchDecision) return;
  const commander = findJudgingCommander(world, operation, preparationTicks);
  if (!commander) return;
  const preferredReadiness = getPreferredReadiness(commander, minimumReadiness);
  const waitForAssembly = readiness < preferredReadiness &&
    canReachPreferredReadinessAtNextReview(world, operation, preferredReadiness);
  return {
    commanderId: commander.id, preference: commander.preference, evaluatedAtTick: world.time.fastTick,
    readiness, preferredReadiness, outcome: waitForAssembly ? "wait-for-assembly" : "proceed",
  };
}

function canReachPreferredReadinessAtNextReview(
  world: WorldState, operation: OffensiveOperation, preferredReadiness: number,
): boolean {
  const nextReview = world.time.fastTick + FAST_TICKS_PER_SLOW_TICK;
  return operation.approachGroups.length > 0 && operation.approachGroups.every((group) => {
    const required = (operation.plannedStrengthByApproach.get(group.regionId) ?? 0) * preferredReadiness;
    if (required <= 0) return false;
    let expected = group.readyStrength;
    if (expected >= required) return true;
    for (const unit of operation.committedManifest) {
      if (unit.approachRegionId === group.regionId && unit.arrivedAtTick === null &&
          unit.estimatedTravelTicks > 0 && unit.estimatedArrivalTick <= nextReview) {
        expected += unit.strength;
      }
    }
    return expected >= required;
  });
}

/** Recovery length multiplier of a deliberate commander, who regroups thoroughly. */
const DELIBERATE_RECOVERY_SCALE = 1.5;
/** Recovery length multiplier of a prompt commander, who returns to the front quickly. */
const PROMPT_RECOVERY_SCALE = 0.5;

/**
 * Ticks an operation's front stays reserved for regrouping before the nation may open its next operation there.
 *
 * Args:
 *   world: The simulated world.
 *   operation: The operation that just ended.
 *   baseTicks: The ordinary recovery length.
 */
export function getTheaterRecoveryTicks(world: WorldState, operation: OffensiveOperation, baseTicks: number): number {
  const commander = getTheaterCommander(world, operation.nationId);
  if (!commander) return baseTicks;
  return Math.round(baseTicks * (commander.preference === "deliberate" ? DELIBERATE_RECOVERY_SCALE : PROMPT_RECOVERY_SCALE));
}
