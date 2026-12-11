import { getUnitIndex } from "./unit-index";
import { campaignShouldStandDown } from "./war-campaign/peace-guidance";
import { getExpeditionCandidates } from "./amphibious-front-priority";
import { getCampaignObjectives } from "./campaign-objectives";
import { getPlayerNation } from "./player-nation";
import { getMoveTicksPerRegion } from "./movement";
import { getDesignTransportCapacity, getFleetTransportCapacity, planTransportLoading } from "./unit-capabilities";
import { getNationalDesign } from "./research";
import { WORLD_BALANCE } from "../data/balance";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { canReachControlled, getControlledDistanceField } from "./ai-geography";
import { createAmphibiousConvoy, removeAmphibiousConvoy } from "./convoy-system";
import { releaseUnitFromFrontAllocation } from "./nation-front-allocations";
import { getUnitCombatStrength } from "./unit-strength";
import type { UnitId, UnitState } from "./unit";
import type { WorldState } from "./world-state";
import { getCachedMaritimePositioningSegments, getCachedMaritimeRoute, isEffectivelyControlledPort, isOperationalTransport } from "./maritime-supply";
import { isOperationalCombatShip } from "./maritime-escort";
import { getMesoById, getNeighborsById, getOwnerByMesoId, getPortTargetsByNation } from "./world-cache";
import { buildWarAdjacency, findWar, isAtWar } from "./war-state";
import { moveNavalUnitToward } from "./naval-pathfinding";
import { FAST_TICK_MS } from "./time";
import { getStrategicProgressAssessment } from "./strategic-progress";
import { getCapitalDefenseAssessment } from "./capital-defense";
import { isNationActive } from "./nation-active";

const PREPARATION_TIMEOUT_TICKS = 2400;
const PREFLIGHT_RETRY_DELAY_TICKS = 60;

export type AmphibiousPhase = "preparing" | "embarking" | "escort-wait" | "transporting" | "landed" | "cancelled";
export type AmphibiousCancellationReason = "campaign-settlement" | "transport-lost" | "transport-capacity" | "escort-lost" | "convoy-lost" | "assets-not-assembled" | "departure-port-lost" | "target-invalid" | "route-invalid" | "war-ended" | "force-lost" | "preparation-timeout" | "strategic-capital-critical";
export type AmphibiousValidationPhase = "planning" | "assembly" | "ready" | "voyage" | "landing";
export type AmphibiousValidationOwner = "strategic-planning" | "fleet-assembly" | "operation-readiness" | "convoy" | "landing";
export type AmphibiousLaunchRejectionReason = "insufficient-strategic-window" | "positioning-unreachable";
export type AmphibiousCapabilityDemandState =
  | "waiting-transport"
  | "waiting-escort"
  | "waiting-landing-force"
  | "assembling"
  | "ready"
  | "expired"
  | "cancelled";

export interface AmphibiousCapabilityDemand {
  playerPlan?: { unitCount: number; launchTick: number };
  id: string;
  nationId: NationId;
  enemyNationId: NationId;
  departurePortId: MesoRegionId;
  destinationPortId: MesoRegionId;
  routeRegionIds: MesoRegionId[];
  reasonFlags: string[];
  desiredTransportCount: number;
  desiredEscortCount: number;
  desiredLandingUnitCount: number;
  requiredLandingStrength: number;
  observedCoastalStrength: number;
  observedReserveStrength: number;
  landingScore: number;
  strategicValue: number;
  immediateDefenderStrength: number;
  reactionStrength: number;
  shortReactionStrength: number;
  mediumReactionStrength: number;
  selectedReason: string;
  targetTypes: AmphibiousTargetType[];
  assaultRatio: number;
  launchReady: boolean;
  waitingReason: string | null;
  forceAssemblyDelayRecorded: boolean;
  priority: number;
  createdAtTick: number;
  lastValidatedAtTick: number;
  state: AmphibiousCapabilityDemandState;
  availableTransportCount: number;
  availableEscortCount: number;
  availableLandingUnitCount: number;
  availableLandingStrength: number;
  assignedTransportIds: UnitId[];
  assignedEscortIds: UnitId[];
  assignedLandingUnitIds: UnitId[];
  /** Naval IDs are populated only by a complete, all-or-nothing fleet lease. */
  fleetLeaseStartedAtTick: number | null;
  fleetReachableAtTick: number | null;
  assemblyStartedAtTick: number | null;
  assemblyCompletedAtTick: number | null;
  assemblyEtaTicks: number;
  initialAssemblyEtaTicks: number;
  readyAtTick: number | null;
  operationCreatedAtTick: number | null;
  operationId: string | null;
  kind: "landing" | "bridgehead-reinforcement";
  bridgeheadCampaignId: string | null;
  waveNumber: number | null;
}

/** Optional diagnostic-only observer. It does not participate in simulation decisions. */
export interface AmphibiousOperationConnectionDiagnostic {
  demandId: string;
  tick: number;
  stage: "candidate" | "operation-creation";
  candidateAvailable?: boolean;
  gates: Record<string, boolean | number | null>;
  failedGates: string[];
  launchFeasibility?: AmphibiousLaunchFeasibilityDiagnostic;
}

/** Exact inputs and intermediate values used by a launch-feasibility decision. */
export interface AmphibiousLaunchFeasibilityDiagnostic {
  estimatedAssemblyTicks: number;
  estimatedTransportDelayTicks: number;
  estimatedEscortDelayTicks: number;
  estimatedEmbarkationTicks: number;
  estimatedVoyageTicks: number;
  estimatedLandingTicks: number;
  estimatedLaunchTicks: number;
  estimatedCompletionTicks: number;
  routeSegmentCount: number;
  convoyMoveTicks: number;
  opportunityWindowTicks: number;
  safetyMarginTicks: number;
  safetyMarginThresholdTicks: 0;
  rejectionCondition: "safety-margin-negative" | "accepted";
  reason: AmphibiousLaunchRejectionReason | null;
  reasonFlags: string[];
  opportunityWindow: {
    source: "strategic" | "bridgehead-priority";
    surrenderThreshold: number | null;
    enemySurrenderScore: number | null;
    resistance: number | null;
    resistanceWindowTicks: number | null;
    warAgeTicks: number | null;
    ageWindowTicks: number | null;
    afterAgeCapTicks: number | null;
    strategicProgressScore: number | null;
    strategicProgressMultiplier: number | null;
    afterStrategicProgressTicks: number | null;
    activeLandOffensiveCount: number | null;
    activeLandOffensiveMultiplier: number | null;
    afterActiveLandOffensiveTicks: number | null;
    enemyCapitalThreat: string | null;
    afterEnemyCapitalCapTicks: number | null;
    ownCapitalThreat: string | null;
    afterOwnCapitalCapTicks: number | null;
    finalWindowTicks: number;
  };
}

export interface AmphibiousDiagnosticObserver {
  onOperationConnection?(event: AmphibiousOperationConnectionDiagnostic): void;
  onOperationLifecycle?(event: { tick: number; operationId: string; demandId: string | null; campaignId: string | null; phase: string; decision: "continue" | "abort" | "launch" | "landed" | "cancelled"; reason: string | null; destinationPortId: string; destinationOwnerId: string | null; remainingRouteSegments: number; ownCapitalThreat: string | null; enemyCapitalThreat: string | null; warActive: boolean }): void;
}

export type AmphibiousStrategicWindowDiagnosticPolicy = "baseline-360" | "relaxed-540" | "soft-0.75";

let amphibiousDiagnosticObserver: AmphibiousDiagnosticObserver | null = null;
let amphibiousStrategicWindowDiagnosticPolicy: AmphibiousStrategicWindowDiagnosticPolicy | null = null;
let amphibiousHybridDiagnosticPolicy = false;
let amphibiousHybridV2DiagnosticPolicy = false;

/** Installs a temporary observer for diagnostics. Passing null removes it. */
export function setAmphibiousDiagnosticObserver(observer: AmphibiousDiagnosticObserver | null): void {
  amphibiousDiagnosticObserver = observer;
}

/** Diagnostic-only override. Normal gameplay always uses the null/default policy. */
export function setAmphibiousStrategicWindowDiagnosticPolicy(
  policy: AmphibiousStrategicWindowDiagnosticPolicy | null,
): void {
  amphibiousStrategicWindowDiagnosticPolicy = policy;
}
/** Diagnostic-only experimental lifecycle switch. Normal gameplay keeps this false. */
export function setAmphibiousHybridDiagnosticPolicy(enabled: boolean): void { amphibiousHybridDiagnosticPolicy = enabled; }
/** Diagnostic-only v2: hold before launch while the canonical capital state is critical. */
export function setAmphibiousHybridV2DiagnosticPolicy(enabled: boolean): void { amphibiousHybridV2DiagnosticPolicy = enabled; }

function reportOperationConnection(event: AmphibiousOperationConnectionDiagnostic): void {
  amphibiousDiagnosticObserver?.onOperationConnection?.(event);
}

/** A durable, per-nation minimum fleet provisioned for an active maritime war. */
export interface AmphibiousFleetReadinessTarget {
  nationId: NationId;
  enemyNationId: NationId;
  departurePortId: MesoRegionId;
  desiredTransportCount: number;
  desiredEscortCount: number;
  lastOpportunityAtTick: number;
}

export interface AmphibiousLaunchFeasibility {
  evaluatedAtTick: number;
  estimatedAssemblyTicks: number;
  estimatedTransportDelayTicks: number;
  estimatedEscortDelayTicks: number;
  estimatedEmbarkationTicks: number;
  estimatedVoyageTicks: number;
  estimatedLandingTicks: number;
  estimatedCompletionTicks: number;
  estimatedCompletionTick: number;
  estimatedOpportunityWindowTicks: number;
  safetyMarginTicks: number;
  accepted: boolean;
  reason: AmphibiousLaunchRejectionReason | null;
  reasonFlags: string[];
}

export interface AmphibiousLaunchRejection extends AmphibiousLaunchFeasibility {
  nationId: NationId;
  enemyNationId: NationId;
  departurePortId: MesoRegionId;
  destinationPortId: MesoRegionId;
  falsePositiveEvaluated: boolean;
}

export interface AmphibiousManifestAssignment {
  unitId: UnitId;
  departurePortId: MesoRegionId;
  controlledDistance: number;
  estimatedArrivalTick: number;
  strength: number;
  arrivedAtTick: number | null;
}

export interface AmphibiousOperation {
  id: string;
  capabilityDemandId: string;
  fleetReadyAtTick: number;
  nationId: NationId;
  enemyNationId: NationId;
  phase: AmphibiousPhase;
  departurePortId: MesoRegionId;
  destinationPortId: MesoRegionId;
  routeRegionIds: MesoRegionId[];
  manifest: AmphibiousManifestAssignment[];
  assignedUnitIds: UnitId[];
  transportIds: UnitId[];
  transportId: UnitId;
  escortIds: UnitId[];
  requiredEscortCount: number;
  convoyId: string | null;
  convoyIds: string[];
  requiredStrength: number;
  assignedStrength: number;
  preparationLeaseStartedAtTick: number;
  preparationLeaseEndedAtTick: number | null;
  phaseStartedAtTick: number;
  completedAtTick: number | null;
  cancellationReason: AmphibiousCancellationReason | null;
  reasonFlags: string[];
  landingScore: number;
  strategicValue: number;
  immediateDefenderStrength: number;
  reactionStrength: number;
  selectedReason: string;
  targetTypes: AmphibiousTargetType[];
  launchFeasibility: AmphibiousLaunchFeasibility;
  launchedAtTick: number | null;
  beachheadOutcome: "pending" | "success" | "failure";
  beachheadEvaluatedAtTick: number | null;
  kind: "landing" | "bridgehead-reinforcement";
  bridgeheadCampaignId: string | null;
  waveNumber: number | null;
}

export type BridgeheadCampaignStatus = "active" | "completed" | "destroyed" | "cancelled";
export type BridgeheadCampaignSupplyStatus = "supplied" | "isolated" | "unknown";

export interface BridgeheadCampaign {
  id: string;
  nationId: NationId;
  enemyNationId: NationId;
  originOperationId: string;
  departurePortId: MesoRegionId;
  destinationPortId: MesoRegionId;
  routeRegionIds: MesoRegionId[];
  operationalRegionIds: MesoRegionId[];
  /** Territory held when the landing survived; used for campaign progress. */
  initialOperationalRegionIds: MesoRegionId[];
  campaignUnitIds: UnitId[];
  status: BridgeheadCampaignStatus;
  completionReason: string | null;
  createdAtTick: number;
  updatedAtTick: number;
  desiredStrength: number;
  initialBridgeheadStrength: number;
  currentStrength: number;
  reinforcementDeficit: number;
  currentTransportCapacity: number;
  currentEscortCapacity: number;
  supplyStatus: BridgeheadCampaignSupplyStatus;
  currentWave: number;
  completedWaves: number;
  activeDemandId: string | null;
  activeOperationId: string | null;
  pendingTransportCount: number;
  pendingEscortCount: number;
  campaignPriority: number;
  expansionScore: number;
  operationalObjectiveId: MesoRegionId | null;
  maximumStrength: number;
  regionsCaptured: number;
  citiesCaptured: number;
  portsCaptured: number;
  lastWaveCompletedAtTick: number | null;
  waitingReason: string;
}

export interface AmphibiousOperationState {
  version: number;
  nextOperationNumber: number;
  nextCapabilityDemandNumber: number;
  nextBridgeheadCampaignNumber: number;
  operations: AmphibiousOperation[];
  capabilityDemands: AmphibiousCapabilityDemand[];
  fleetReadinessTargets: AmphibiousFleetReadinessTarget[];
  bridgeheadCampaigns: BridgeheadCampaign[];
  operationByUnitId: Map<UnitId, AmphibiousOperation>;
  capabilityDemandByUnitId: Map<UnitId, AmphibiousCapabilityDemand>;
  opportunities: number;
  landingPlans: number;
  cancelledPlans: number;
  completedLandings: number;
  embarkationDelayTicks: number;
  transportAssignments: number;
  escortWaitingTicks: number;
  convoyTravelTicks: number;
  transportLosses: number;
  failedLandings: number;
  successfulBeachheads: number;
  failedBeachheads: number;
  assaultStrengthSamples: number;
  totalRequiredAssaultStrength: number;
  totalAssignedAssaultStrength: number;
  utilizationSamples: number;
  totalTransportUtilization: number;
  totalEscortUtilization: number;
  launchesDelayedForForceAssembly: number;
  beachheadSurvivalSamples: number;
  totalBeachheadSurvivalTicks: number;
  evaluationCpuMs: number;
  movementCpuMs: number;
  launchRejections: AmphibiousLaunchRejection[];
  operationsRejected: number;
  operationsAccepted: number;
  feasibilitySampleCount: number;
  totalEstimatedCompletionTicks: number;
  totalOpportunityWindowTicks: number;
  totalSafetyMarginTicks: number;
  falsePositiveCount: number;
  falseNegativeCount: number;
  launchedOperations: number;
  totalCancellationAgeTicks: number;
  capabilityDemandsCreated: number;
  capabilityDemandsSatisfied: number;
  capabilityDemandsExpired: number;
  capabilityDemandsCancelled: number;
  capabilityDemandWaitSamples: number;
  totalCapabilityDemandWaitingTicks: number;
  fleetBuildLatencySamples: number;
  totalFleetBuildLatencyTicks: number;
  operationCreationLatencySamples: number;
  totalOperationCreationLatencyTicks: number;
  capabilityProductionRequests: number;
  capabilityTransportDemand: number;
  capabilityEscortDemand: number;
  capabilityEvaluationCpuMs: number;
  capabilityAssemblyCpuMs: number;
  fleetReachableCount: number;
  fleetAssemblyCount: number;
  assemblyDurationSamples: number;
  totalAssemblyDurationTicks: number;
  assemblyEtaSamples: number;
  totalAssemblyEtaTicks: number;
  assemblySuccesses: number;
  fleetReadyCount: number;
  readyToLaunchLatencySamples: number;
  totalReadyToLaunchLatencyTicks: number;
  positioningTicksRemovedSamples: number;
  totalPositioningTicksRemoved: number;
  planningFailures: number;
  assemblyFailures: number;
  readyFailures: number;
  voyageFailures: number;
  landingFailures: number;
  departurePortCancellations: number;
  landingSiteSamples: number;
  totalLandingScore: number;
  totalStrategicValue: number;
  totalImmediateDefenderStrength: number;
  totalReactionStrength: number;
  landingSiteChanges: number;
  capitalTargets: number;
  portTargets: number;
  strategicCityTargets: number;
  successfulCapitalBeachheads: number;
  successfulPortBeachheads: number;
  successfulStrategicCityBeachheads: number;
  fleetLeaseAttempts: number;
  successfulFleetLeases: number;
  failedFleetLeaseAttempts: number;
  partialFleetReservationsPrevented: number;
  fleetContentionEvents: number;
  idleReservedTransportTicks: number;
  idleReservedEscortTicks: number;
  bridgeheadLifetimeTicks: number;
  bridgeheadLifetimeSamples: number;
  bridgeheadWaveTotal: number;
  bridgeheadWaveIntervalTicks: number;
  bridgeheadWaveIntervalSamples: number;
  bridgeheadMaximumStrength: number;
  bridgeheadRegionsCaptured: number;
  bridgeheadCitiesCaptured: number;
  bridgeheadPortsCaptured: number;
  bridgeheadCampaignVictories: number;
  bridgeheadCampaignFailures: number;
  bridgeheadExpansionScoreTotal: number;
  bridgeheadExpansionSamples: number;
}

export type AmphibiousTargetType = "capital" | "port" | "beach" | "strategic-city";

export function createAmphibiousOperationState(): AmphibiousOperationState {
  return { version: 0, nextOperationNumber: 0, nextCapabilityDemandNumber: 0,
    nextBridgeheadCampaignNumber: 0,
    operations: [], capabilityDemands: [], fleetReadinessTargets: [], bridgeheadCampaigns: [], operationByUnitId: new Map(),
    capabilityDemandByUnitId: new Map(),
    opportunities: 0, landingPlans: 0, cancelledPlans: 0, completedLandings: 0,
    embarkationDelayTicks: 0, transportAssignments: 0, escortWaitingTicks: 0,
    convoyTravelTicks: 0, transportLosses: 0, failedLandings: 0,
    successfulBeachheads: 0, failedBeachheads: 0,
    assaultStrengthSamples: 0, totalRequiredAssaultStrength: 0,
    totalAssignedAssaultStrength: 0, utilizationSamples: 0,
    totalTransportUtilization: 0, totalEscortUtilization: 0,
    launchesDelayedForForceAssembly: 0, beachheadSurvivalSamples: 0,
    totalBeachheadSurvivalTicks: 0, evaluationCpuMs: 0, movementCpuMs: 0,
    launchRejections: [], operationsRejected: 0, operationsAccepted: 0,
    feasibilitySampleCount: 0, totalEstimatedCompletionTicks: 0,
    totalOpportunityWindowTicks: 0, totalSafetyMarginTicks: 0,
    falsePositiveCount: 0, falseNegativeCount: 0, launchedOperations: 0,
    totalCancellationAgeTicks: 0,
    capabilityDemandsCreated: 0, capabilityDemandsSatisfied: 0,
    capabilityDemandsExpired: 0, capabilityDemandsCancelled: 0,
    capabilityDemandWaitSamples: 0, totalCapabilityDemandWaitingTicks: 0,
    fleetBuildLatencySamples: 0, totalFleetBuildLatencyTicks: 0,
    operationCreationLatencySamples: 0, totalOperationCreationLatencyTicks: 0,
    capabilityProductionRequests: 0, capabilityTransportDemand: 0,
    capabilityEscortDemand: 0, capabilityEvaluationCpuMs: 0,
    capabilityAssemblyCpuMs: 0, fleetReachableCount: 0, fleetAssemblyCount: 0,
    assemblyDurationSamples: 0, totalAssemblyDurationTicks: 0,
    assemblyEtaSamples: 0, totalAssemblyEtaTicks: 0, assemblySuccesses: 0,
    fleetReadyCount: 0, readyToLaunchLatencySamples: 0,
    totalReadyToLaunchLatencyTicks: 0, positioningTicksRemovedSamples: 0,
    totalPositioningTicksRemoved: 0,
    planningFailures: 0, assemblyFailures: 0, readyFailures: 0,
    voyageFailures: 0, landingFailures: 0, departurePortCancellations: 0,
    landingSiteSamples: 0, totalLandingScore: 0, totalStrategicValue: 0,
    totalImmediateDefenderStrength: 0, totalReactionStrength: 0,
    landingSiteChanges: 0, capitalTargets: 0, portTargets: 0,
    strategicCityTargets: 0, successfulCapitalBeachheads: 0,
    successfulPortBeachheads: 0, successfulStrategicCityBeachheads: 0,
    fleetLeaseAttempts: 0, successfulFleetLeases: 0, failedFleetLeaseAttempts: 0,
    partialFleetReservationsPrevented: 0, fleetContentionEvents: 0,
    idleReservedTransportTicks: 0, idleReservedEscortTicks: 0,
    bridgeheadLifetimeTicks: 0, bridgeheadLifetimeSamples: 0,
    bridgeheadWaveTotal: 0, bridgeheadWaveIntervalTicks: 0,
    bridgeheadWaveIntervalSamples: 0, bridgeheadMaximumStrength: 0,
    bridgeheadRegionsCaptured: 0, bridgeheadCitiesCaptured: 0,
    bridgeheadPortsCaptured: 0, bridgeheadCampaignVictories: 0,
    bridgeheadCampaignFailures: 0, bridgeheadExpansionScoreTotal: 0,
    bridgeheadExpansionSamples: 0 };
}

/** Slow-tick strategic evaluator. It only considers cached ports, fronts and supply data. */
export function queuePlayerLanding(
  world: WorldState, departure: MesoRegionId, destination: MesoRegionId, unitCount: number, launchTick: number,
): AmphibiousCapabilityDemand | null {
  const player = getPlayerNation(world);
  if (!WORLD_BALANCE.unit.naval?.amphibiousEnabled || player?.commandMode !== "assisted" ||
    !Number.isSafeInteger(unitCount) || unitCount < 1 ||
    !Number.isSafeInteger(launchTick) || launchTick < world.time.fastTick) return null;
  const nationId = player.nationId;
  const enemyId = world.occupation.mesoById.get(destination) ?? getOwnerByMesoId(world).get(destination);
  if (!enemyId || unitCount > world.units.filter((unit) => unit.nationId === nationId && unit.domain === "land").length ||
    !isAtWar(nationId, enemyId, buildWarAdjacency(world.wars)) ||
    !isEffectivelyControlledPort(world, nationId, departure) ||
    !isValidLandingSite(world, nationId, enemyId, destination)) return null;
  if (world.amphibiousOperations.capabilityDemands.some((item) =>
    item.nationId === nationId && item.destinationPortId === destination && isActiveCapabilityDemand(item))) return null;
  const candidate = chooseCandidate(world, nationId, enemyId, [departure], [destination]);
  if (!candidate) return null;
  const demand = createCapabilityDemand(world, candidate, { unitCount, launchTick });
  player.landingPlanIds.add(demand.id);
  return demand;
}

export function cancelPlayerLanding(world: WorldState, id: string): boolean {
  const player = getPlayerNation(world);
  const demand = world.amphibiousOperations.capabilityDemands.find((item) => item.id === id);
  if (!player?.landingPlanIds.has(id) || !demand || !isActiveCapabilityDemand(demand)) return false;
  expireCapabilityDemand(world, demand);
  rebuildOwnership(world);
  return true;
}

function updatePlayerLanding(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const player = getPlayerNation(world);
  const { nationId, enemyNationId, departurePortId, destinationPortId } = demand;
  const valid = player?.commandMode === "assisted" && player.landingPlanIds.has(demand.id) &&
    isAtWar(nationId, enemyNationId, buildWarAdjacency(world.wars)) &&
    isEffectivelyControlledPort(world, nationId, departurePortId) &&
    isValidLandingSite(world, nationId, enemyNationId, destinationPortId);
  const candidate = valid
    ? chooseCandidate(world, nationId, enemyNationId, [departurePortId], [destinationPortId]) : null;
  if (!candidate) {
    expireCapabilityDemand(world, demand);
    return;
  }
  applyCandidateToDemand(world, demand, candidate);
  refreshCapabilityProgress(world, demand);
  if (demand.state === "ready" && world.time.fastTick >= demand.playerPlan!.launchTick) {
    createOperationForDemand(world, demand, candidate);
  }
}

export function updateAmphibiousPlanning(world: WorldState): void {
  if (!WORLD_BALANCE.unit.naval?.amphibiousEnabled) return;
  const startedAt = world.instrumentation ? performance.now() : 0;
  reconcileOperations(world);
  evaluateRejectedOutcomes(world);
  updateBridgeheadCampaigns(world);
  const activeNations = new Set(world.amphibiousOperations.operations
    .filter((operation) => operation.phase !== "landed" && operation.phase !== "cancelled")
    .map((operation) => operation.nationId));
  for (const campaign of world.amphibiousOperations.bridgeheadCampaigns) {
    if (campaign.status === "active") activeNations.add(campaign.nationId);
  }
  const warAdjacency = buildWarAdjacency(world.wars);
  const recentRejections = new Set(world.amphibiousOperations.launchRejections
    .filter((rejection) => world.time.fastTick - rejection.evaluatedAtTick < PREFLIGHT_RETRY_DELAY_TICKS)
    .map((rejection) => landingRouteKey(rejection.nationId, rejection.departurePortId, rejection.destinationPortId)));
  const portsByNation = getPortTargetsByNation(world);
  const player = getPlayerNation(world);
  const playerCommands = player?.commandMode !== "automatic" ? player?.nationId : undefined;
  for (const demand of world.amphibiousOperations.capabilityDemands) {
    if (!isActiveCapabilityDemand(demand)) continue;
    if (demand.playerPlan) {
      updatePlayerLanding(world, demand);
      continue;
    }
    if (demand.nationId === playerCommands || getCapitalDefenseAssessment(world, demand.nationId)?.threatLevel === "critical") {
      expireCapabilityDemand(world, demand);
      continue;
    }
    if (demand.kind === "bridgehead-reinforcement") {
      const campaign = world.amphibiousOperations.bridgeheadCampaigns.find((item) =>
        item.id === demand.bridgeheadCampaignId && item.status === "active");
      const candidate = campaign ? reinforcementCandidate(world, campaign, demand.requiredLandingStrength) : null;
      if (!candidate) {
        if (!campaign) expireCapabilityDemand(world, demand);
        else {
          demand.waitingReason = campaign.waitingReason = "waiting for a valid reinforcement route";
          world.amphibiousOperations.version += 1;
        }
        continue;
      }
      applyCandidateToDemand(world, demand, candidate);
      refreshCapabilityProgress(world, demand);
      if (demand.state === "ready") createOperationForDemand(world, demand, candidate);
      activeNations.add(demand.nationId);
      continue;
    }
    if (campaignShouldStandDown(world, demand.nationId, demand.enemyNationId)) {
      expireCapabilityDemand(world, demand);
      continue;
    }
    const ownPorts = (portsByNation.get(demand.nationId) ?? [])
      .filter((id) => isEffectivelyControlledPort(world, demand.nationId, id));
    const enemyPorts = getLandingSites(world, demand.enemyNationId, portsByNation.get(demand.enemyNationId) ?? [])
      .filter((id) => isValidLandingSite(world, demand.nationId, demand.enemyNationId, id));
    const committed = hasCompleteFleetLease(demand) && ownPorts.includes(demand.departurePortId);
    const opportunityValid = isAtWar(demand.nationId, demand.enemyNationId, warAdjacency) &&
      ownPorts.length > 0 && enemyPorts.length > 0 &&
      (committed || isStrategicOpportunity(world, demand.nationId, demand.enemyNationId));
    let candidate = opportunityValid && committed && enemyPorts.includes(demand.destinationPortId)
      ? chooseCandidate(world, demand.nationId, demand.enemyNationId, [demand.departurePortId], [demand.destinationPortId], recentRejections)
      : null;
    if (opportunityValid && !candidate) {
      candidate = chooseCandidate(world, demand.nationId, demand.enemyNationId, ownPorts, enemyPorts, recentRejections);
    }
    if (demand.readyAtTick !== null) reportOperationConnection({
      demandId: demand.id, tick: world.time.fastTick, stage: "candidate", candidateAvailable: candidate !== null,
      gates: {
        warActive: isAtWar(demand.nationId, demand.enemyNationId, warAdjacency), controlledDeparturePortCount: ownPorts.length,
        validDestinationPortCount: enemyPorts.length, strategicOpportunity: committed || isStrategicOpportunity(world, demand.nationId, demand.enemyNationId),
        candidateAvailable: candidate !== null,
      },
      failedGates: [
        ...(!isAtWar(demand.nationId, demand.enemyNationId, warAdjacency) ? ["war-ended"] : []),
        ...(ownPorts.length === 0 ? ["no-controlled-departure-port"] : []),
        ...(enemyPorts.length === 0 ? ["no-valid-destination-port"] : []),
        ...(!committed && !isStrategicOpportunity(world, demand.nationId, demand.enemyNationId) ? ["strategic-opportunity-lost"] : []),
        ...(opportunityValid && candidate === null ? ["no-valid-candidate"] : []),
      ],
    });
    if (!candidate) {
      expireCapabilityDemand(world, demand);
      continue;
    }
    applyCandidateToDemand(world, demand, candidate);
    refreshCapabilityProgress(world, demand);
    if (demand.state === "ready") createOperationForDemand(world, demand, candidate);
    activeNations.add(demand.nationId);
  }
  for (const nation of [...world.nations].sort((a, b) => compareIds(a.id, b.id))) {
    if (nation.id === playerCommands || activeNations.has(nation.id) ||
      getCapitalDefenseAssessment(world, nation.id)?.threatLevel === "critical") continue;
    const ownPorts = (portsByNation.get(nation.id) ?? []).filter((id) => isEffectivelyControlledPort(world, nation.id, id));
    if (ownPorts.length === 0) continue;
    const enemies = [...(warAdjacency.get(nation.id) ?? [])].sort(compareIds);
    let best: LandingCandidate | null = null;
    for (const enemyId of enemies) {
      if (campaignShouldStandDown(world, nation.id, enemyId)) continue;
      const enemyPorts = getLandingSites(world, enemyId, portsByNation.get(enemyId) ?? [])
        .filter((id) => isValidLandingSite(world, nation.id, enemyId, id));
      if (enemyPorts.length === 0 || !isStrategicOpportunity(world, nation.id, enemyId)) continue;
      const candidate = chooseCandidate(world, nation.id, enemyId, ownPorts, enemyPorts, recentRejections);
      if (candidate && (!best || candidate.score > best.score)) best = candidate;
    }
    if (!best) continue;
    world.amphibiousOperations.opportunities += 1;
    world.instrumentation?.incrementCounter("amphibious.opportunities");
    const demand = createCapabilityDemand(world, best);
    refreshCapabilityProgress(world, demand);
    if (demand.state === "ready") createOperationForDemand(world, demand, best);
  }
  rebuildOwnership(world);
  if (world.instrumentation) {
    const elapsed = performance.now() - startedAt;
    world.amphibiousOperations.evaluationCpuMs += elapsed;
    world.amphibiousOperations.capabilityEvaluationCpuMs += elapsed;
    world.instrumentation.recordDuration("amphibious.evaluation", elapsed);
    world.instrumentation.recordDuration("amphibious.planning", elapsed);
  }
}

/** Fast-tick lifecycle coordinator; movement itself remains owned by land movement and Convoy. */
export function updateAmphibiousOperations(world: WorldState): void {
  if (!WORLD_BALANCE.unit.naval?.amphibiousEnabled) return;
  const startedAt = world.instrumentation ? performance.now() : 0;
  const unitById = getUnitIndex(world);
  for (const operation of world.amphibiousOperations.operations) {
    if (operation.phase === "landed" || operation.phase === "cancelled") continue;
    if (operation.phase === "transporting") {
      // Once at sea, losing cover exposes the transports to attack. Surviving
      // transports continue along the route with the troops still aboard.
      const lostEscorts = operation.escortIds.filter((id) => !isOperationalCombatShip(unitById.get(id), operation.nationId));
      if (lostEscorts.length > 0) {
        operation.escortIds = operation.escortIds.filter((id) => !lostEscorts.includes(id));
        for (const id of lostEscorts) {
          const escort = unitById.get(id);
          if (escort) resetMovement(escort);
        }
        for (const id of operation.convoyIds) {
          const convoy = world.supplyAssessment.convoys.convoyById.get(id);
          if (!convoy) continue;
          convoy.escortIds = convoy.escortIds.filter((escortId) => !lostEscorts.includes(escortId));
          convoy.members = convoy.members.filter((member) => !lostEscorts.includes(member.unitId));
        }
        world.amphibiousOperations.version += 1;
      }
    }
    const validation = getAmphibiousOperationValidation(world, operation, unitById);
    if (validation.failures.length > 0) {
      cancelOperation(world, operation, validation.failures[0]!, validation.phase, unitById);
      continue;
    }
    const demand = world.amphibiousOperations.capabilityDemands.find((item) => item.id === operation.capabilityDemandId);
    if (operation.phase !== "transporting" && operation.kind === "landing" && !demand?.playerPlan &&
      campaignShouldStandDown(world, operation.nationId, operation.enemyNationId)) {
      cancelOperation(world, operation, "campaign-settlement", validation.phase, unitById, "withdrawal");
      continue;
    }
    const force = operation.assignedUnitIds.map((id) => unitById.get(id)).filter((u): u is UnitState => !!u);
    if (operation.phase === "preparing" || operation.phase === "embarking") {
      operation.phase = "embarking";
      let allArrived = true;
      for (const assignment of operation.manifest) {
        const unit = unitById.get(assignment.unitId);
        if (!unit) continue;
        if (unit.regionId === operation.departurePortId) {
          assignment.arrivedAtTick ??= world.time.fastTick;
          unit.moveTargetId = null;
        } else {
          allArrived = false;
          unit.moveTargetId = operation.departurePortId;
        }
      }
      if (!allArrived) { world.amphibiousOperations.embarkationDelayTicks += 1; continue; }
      const transports = operation.transportIds.map((id) => unitById.get(id))
        .filter((unit): unit is UnitState => !!unit);
      const fleetAtPort = transports.every((transport) => {
        if (transport.regionId !== operation.departurePortId) {
          positionShipAtPort(world, transport, operation.departurePortId);
          return false;
        }
        return true;
      });
      if (!fleetAtPort) continue;
      const loading = planTransportLoading(transports, force);
      if (!loading) { cancelOperation(world, operation, "transport-capacity", "ready", unitById); continue; }
      for (const { transport, cargo } of loading) for (const unit of cargo) {
        resetMovement(unit); unit.amphibiousEmbarkRequested = false; transport.cargoUnits.push(unit);
      }
      const cargoIds = new Set(force.map((unit) => unit.id));
      world.units = world.units.filter((unit) => !cargoIds.has(unit.id));
      operation.phase = "escort-wait";
      operation.phaseStartedAtTick = world.time.fastTick;
      operation.preparationLeaseEndedAtTick = world.time.fastTick;
      continue;
    }
    const transports = operation.transportIds.map((id) => unitById.get(id))
      .filter((unit): unit is UnitState => !!unit);
    if (operation.phase === "escort-wait") {
      if (amphibiousHybridV2DiagnosticPolicy && getCapitalDefenseAssessment(world, operation.nationId)?.threatLevel === "critical") {
        reportLifecycle(world, operation, "continue", "held-capital-critical");
        continue;
      }
      if (operation.escortIds.length < operation.requiredEscortCount) {
        world.amphibiousOperations.escortWaitingTicks += 1;
        continue;
      }
      const escortsReady = operation.escortIds.every((id) => {
        const escort = unitById.get(id);
        if (!escort) return false;
        if (escort.regionId !== operation.departurePortId) positionShipAtPort(world, escort, operation.departurePortId);
        return escort.regionId === operation.departurePortId;
      });
      if (!escortsReady) { world.amphibiousOperations.escortWaitingTicks += 1; continue; }
      operation.convoyIds = transports.map((transport, index) => {
        const escortIds = operation.escortIds.filter((_, escortIndex) =>
          escortIndex % transports.length === index);
        return createAmphibiousConvoy(world, `${operation.id}:transport:${index}`, transport.id, escortIds,
          operation.routeRegionIds, operation.departurePortId, operation.destinationPortId).id;
      });
      operation.convoyId = operation.convoyIds[0] ?? null;
      operation.phase = "transporting";
      operation.phaseStartedAtTick = world.time.fastTick;
      operation.launchedAtTick = world.time.fastTick;
      reportLifecycle(world, operation, "launch", null);
      world.amphibiousOperations.launchedOperations += 1;
      world.amphibiousOperations.readyToLaunchLatencySamples += 1;
      world.amphibiousOperations.totalReadyToLaunchLatencyTicks +=
        Math.max(0, world.time.fastTick - operation.fleetReadyAtTick);
      continue;
    }
    if (operation.phase === "transporting") {
      const ownThreat = getCapitalDefenseAssessment(world, operation.nationId)?.threatLevel;
      const enemyThreat = getCapitalDefenseAssessment(world, operation.enemyNationId)?.threatLevel;
      if (amphibiousHybridDiagnosticPolicy && ownThreat === "critical") {
        reportLifecycle(world, operation, "abort", "strategic-capital-critical");
        cancelOperation(world, operation, "strategic-capital-critical", "voyage", unitById);
        continue;
      }
      if (amphibiousHybridDiagnosticPolicy) reportLifecycle(world, operation, "continue", null);
      world.amphibiousOperations.convoyTravelTicks += 1;
      if (!transports.every((transport) => transport.regionId === operation.destinationPortId)) continue;
      for (const transport of transports) {
        for (const unit of transport.cargoUnits) {
          unit.regionId = operation.destinationPortId;
          resetMovement(unit);
          world.units.push(unit);
        }
        transport.cargoUnits = [];
      }
      completeOperation(world, operation);
      reportLifecycle(world, operation, "landed", null);
    }
  }
  evaluateBeachheads(world);
  rebuildOwnership(world);
  if (world.instrumentation) world.amphibiousOperations.movementCpuMs += performance.now() - startedAt;
}

function reportLifecycle(world: WorldState, operation: AmphibiousOperation, decision: "continue" | "abort" | "launch" | "landed" | "cancelled", reason: string | null): void {
  const demand = world.amphibiousOperations.capabilityDemands.find((item) => item.operationId === operation.id);
  const routeIndex = operation.routeRegionIds.indexOf(operation.transportIds.map((id) => world.units.find((unit) => unit.id === id)?.regionId).find(Boolean) ?? operation.departurePortId);
  amphibiousDiagnosticObserver?.onOperationLifecycle?.({ tick: world.time.fastTick, operationId: operation.id, demandId: demand?.id ?? null, campaignId: operation.bridgeheadCampaignId, phase: operation.phase, decision, reason, destinationPortId: operation.destinationPortId, destinationOwnerId: getOwnerByMesoId(world).get(operation.destinationPortId) ?? null, remainingRouteSegments: Math.max(0, operation.routeRegionIds.length - 1 - Math.max(0, routeIndex)), ownCapitalThreat: getCapitalDefenseAssessment(world, operation.nationId)?.threatLevel ?? null, enemyCapitalThreat: getCapitalDefenseAssessment(world, operation.enemyNationId)?.threatLevel ?? null, warActive: isAtWar(operation.nationId, operation.enemyNationId, buildWarAdjacency(world.wars)) });
}

export function isAmphibiousOwnedUnit(world: WorldState, unitId: UnitId): boolean {
  return world.amphibiousOperations.operationByUnitId.has(unitId) ||
    world.amphibiousOperations.capabilityDemandByUnitId.has(unitId);
}

/** Capability-owned fast-tick assembly. Land movement is progressed by the
 * existing repositioning system; this coordinator only maintains targets and
 * reuses the existing naval positioning movement. */
export function updateAmphibiousCapabilityAssembly(world: WorldState, dtMs: number): void {
  if (!WORLD_BALANCE.unit.naval?.amphibiousEnabled) return;
  const startedAt = world.instrumentation ? performance.now() : 0;
  const unitById = getUnitIndex(world);
  for (const demand of world.amphibiousOperations.capabilityDemands) {
    if (!isActiveCapabilityDemand(demand) || demand.assemblyStartedAtTick === null) continue;
    for (const id of demand.assignedLandingUnitIds) {
      const unit = unitById.get(id);
      if (unit && unit.regionId !== demand.departurePortId) unit.moveTargetId = demand.departurePortId;
    }
    for (const id of [...demand.assignedTransportIds, ...demand.assignedEscortIds]) {
      const unit = unitById.get(id);
      if (unit && unit.regionId !== demand.departurePortId) {
        moveNavalUnitToward(world, unit, demand.departurePortId, dtMs);
      }
    }
    demand.assemblyEtaTicks = Math.max(0, demand.initialAssemblyEtaTicks -
      (world.time.fastTick - demand.assemblyStartedAtTick));
    completeAssemblyIfReady(world, demand, unitById);
  }
  rebuildOwnership(world);
  if (world.instrumentation) {
    const elapsed = performance.now() - startedAt;
    world.amphibiousOperations.capabilityAssemblyCpuMs += elapsed;
    world.instrumentation.recordDuration("amphibious.fleetAssembly", elapsed);
  }
}

function isStrategicOpportunity(world: WorldState, nationId: NationId, enemyId: NationId): boolean {
  const hasLandFront = hasAmphibiousLandFront(world, nationId, enemyId);
  const usefulOffensive = world.offensiveOperations.operations.some((operation) =>
    operation.nationId === nationId && operation.enemyNationId === enemyId && operation.outcome === null);
  return !hasLandFront || !usefulOffensive;
}

function hasAmphibiousLandFront(world: WorldState, nationId: NationId, enemyId: NationId): boolean {
  return world.landFronts.operationalSectors.some((front) =>
    front.sideA.nationId === nationId && front.sideB.nationId === enemyId ||
    front.sideA.nationId === enemyId && front.sideB.nationId === nationId);
}

interface LandingCandidate {
  nationId: NationId;
  enemyId: NationId;
  departure: MesoRegionId;
  destination: MesoRegionId;
  route: MesoRegionId[];
  score: number;
  reasons: string[];
  requiredStrength: number;
  coastalStrength: number;
  reserveStrength: number;
  strategicValue: number;
  immediateDefenderStrength: number;
  reactionStrength: number;
  shortReactionStrength: number;
  mediumReactionStrength: number;
  selectedReason: string;
  targetTypes: AmphibiousTargetType[];
  kind: "landing" | "bridgehead-reinforcement";
  bridgeheadCampaignId: string | null;
  waveNumber: number | null;
}
function landingRouteKey(nation: NationId, departure: MesoRegionId, destination: MesoRegionId): string {
  return `${nation}:${departure}:${destination}`;
}

function chooseCandidate(world: WorldState, nationId: NationId, enemyId: NationId, departures: MesoRegionId[],
  destinations: MesoRegionId[], recentRejections?: ReadonlySet<string>): LandingCandidate | null {
  const startedAt = world.instrumentation ? performance.now() : 0;
  const mesoById = getMesoById(world);
  const neighborsById = getNeighborsById(world);
  const enemyUnits = world.units.filter((unit) => unit.domain === "land" && unit.nationId === enemyId);
  const averageRegionSpan = estimateAverageRegionSpan(world);
  const activeEnemyOperationUnits = new Set(world.offensiveOperations.operations
    .filter((operation) => operation.nationId === enemyId && operation.outcome === null)
    .flatMap((operation) => operation.assignedUnitIds));
  const friendlyObjectives = world.offensiveOperations.operations
    .filter((operation) => operation.nationId === nationId && operation.enemyNationId === enemyId && operation.outcome === null)
    .flatMap((operation) => [operation.primaryTargetRegionId, ...operation.supportingTargetRegionIds]);
  if (world.settings?.warCampaignEnabled) friendlyObjectives.push(...getCampaignObjectives(world, nationId, enemyId));
  const candidates: LandingCandidate[] = [];
  const isPort = (id: MesoRegionId) => mesoById.get(id)?.building === "port";
  for (const destination of [...destinations].sort((a, b) =>
    Number(!!world.settings?.warCampaignEnabled && friendlyObjectives.includes(b)) -
      Number(!!world.settings?.warCampaignEnabled && friendlyObjectives.includes(a)) ||
      Number(isPort(b)) - Number(isPort(a)) || compareIds(a, b)).slice(0, 12)) {
    const port = isPort(destination);
    const estimate = estimateAssaultStrength(world, enemyId, destination, enemyUnits,
      averageRegionSpan, activeEnemyOperationUnits);
    const neighboringIds = neighborsById.get(destination) ?? [];
    const coastalBuildings = [destination, ...neighboringIds].map((id) => mesoById.get(id)?.building);
    const capitalCoast = coastalBuildings.includes("capital");
    const strategicCity = coastalBuildings.includes("city");
    const supplySource = world.supplyAssessment.maritimeLinks.some((link) =>
      link.nationId === enemyId && link.sourcePortId === destination);
    const nearbyFriendlyObjective = friendlyObjectives.some((id) =>
      id === destination || neighboringIds.includes(id));
    const expansionRegions = neighboringIds.filter((id) =>
      mesoById.get(id)?.type === "land" && getOwnerByMesoId(world).get(id) === enemyId).length;
    const value = WORLD_BALANCE.unit.amphibiousAssault.landingValue;
    const strategicValue = (port ? value.port : value.beach) + (capitalCoast ? value.capital : 0) +
      (strategicCity ? value.strategicCity : 0) +
      (supplySource ? value.maritimeSupplySource : 0) +
      (estimate.immediateDefenderStrength === 0 ? value.weakDefense : 0) +
      expansionRegions * value.inlandExpansionPerRegion +
      (nearbyFriendlyObjective ? value.nearbyFriendlyObjective : 0);
    for (const departure of [...departures].sort(compareIds).slice(0, 8)) {
      if (recentRejections?.has(landingRouteKey(nationId, departure, destination))) continue;
      const route = getCachedMaritimeRoute(world, world.supplyAssessment.maritimeConnectivity, departure, destination);
      if (!route) continue;
      const risk = WORLD_BALANCE.unit.amphibiousAssault.landingRisk;
      const score = strategicValue -
        estimate.immediateDefenderStrength * risk.immediateDefenderPerStrength -
        estimate.reactionStrength * risk.reactionPerStrength -
        Math.max(0, route.length - 1) * risk.travelPerRouteSegment;
      const reasons = [port ? "enemy-port" : "open-beach", ...(capitalCoast ? ["capital-coast"] : []),
        ...(strategicCity ? ["strategic-city"] : []),
        ...(supplySource ? ["maritime-supply-source"] : []),
        ...(estimate.immediateDefenderStrength === 0 ? ["weak-coastal-defense"] : []),
        ...(nearbyFriendlyObjective ? ["nearby-friendly-objective"] : []),
        ...(expansionRegions > 1 ? ["inland-expansion"] : []),
        ...(estimate.enemyOperationStrength > 0 ? ["nearby-enemy-operation"] : []),
        ...(estimate.reserveReactionStrength > 0 ? ["local-reserve-concentration"] : [])];
      const selectedReason = selectLandingReason({ capitalCoast, strategicCity, supplySource,
        weakDefense: estimate.immediateDefenderStrength === 0, nearbyFriendlyObjective,
        expansionRegions, reactionStrength: estimate.reactionStrength });
      const targetTypes: AmphibiousTargetType[] = [port ? "port" : "beach",
        ...(capitalCoast ? ["capital" as const] : []),
        ...(strategicCity ? ["strategic-city" as const] : [])];
      candidates.push({ nationId, enemyId, departure, destination, route,
        score, reasons, requiredStrength: estimate.requiredStrength,
        coastalStrength: estimate.immediateDefenderStrength,
        reserveStrength: estimate.reactionStrength, strategicValue,
        immediateDefenderStrength: estimate.immediateDefenderStrength,
        reactionStrength: estimate.reactionStrength,
        shortReactionStrength: estimate.shortReactionStrength,
        mediumReactionStrength: estimate.mediumReactionStrength,
        selectedReason, targetTypes, kind: "landing", bridgeheadCampaignId: null, waveNumber: null });
    }
  }
  candidates.sort((a, b) => b.score - a.score || compareIds(a.destination, b.destination) || compareIds(a.departure, b.departure));
  const preferred = candidates[0];
  const failedSites = getRecentlyFailedLandingSites(world, nationId, enemyId);
  const alternative = preferred && failedSites.has(preferred.destination)
    ? candidates.find((candidate) => !failedSites.has(candidate.destination) &&
      candidate.requiredStrength <= preferred.requiredStrength * 1.25 &&
      candidate.route.length <= preferred.route.length * 2)
    : undefined;
  const selected = alternative ?? preferred ?? null;
  if (world.instrumentation) {
    world.instrumentation.recordDuration("amphibious.landingSiteEvaluation", performance.now() - startedAt);
  }
  return selected;
}

const FAILED_LANDING_RETRY_TICKS = 600;

function getRecentlyFailedLandingSites(world: WorldState, nationId: NationId, enemyId: NationId): Set<MesoRegionId> {
  const sites = new Set<MesoRegionId>();
  const war = findWar(world.wars, nationId, enemyId);
  if (!war) return sites;
  const cutoff = Math.max(war.startedAtFastTick, world.time.fastTick - FAILED_LANDING_RETRY_TICKS);
  for (const operation of world.amphibiousOperations.operations) {
    if (operation.kind !== "landing" || operation.nationId !== nationId || operation.enemyNationId !== enemyId ||
      operation.launchedAtTick === null || operation.launchedAtTick < war.startedAtFastTick) continue;

    const lostAtSea = operation.cancellationReason === "transport-lost" || operation.cancellationReason === "convoy-lost";
    const failedAt = operation.beachheadOutcome === "failure" ? operation.beachheadEvaluatedAtTick
      : lostAtSea ? operation.completedAtTick : null;
    if (failedAt !== null && failedAt >= cutoff) sites.add(operation.destinationPortId);
  }
  return sites;
}

function estimateAssaultStrength(
  world: WorldState,
  enemyId: NationId,
  destination: MesoRegionId,
  providedEnemyUnits?: readonly UnitState[],
  providedAverageRegionSpan?: number,
  providedEnemyOperationUnits?: ReadonlySet<UnitId>,
): { requiredStrength: number; immediateDefenderStrength: number; reactionStrength: number;
  shortReactionStrength: number; mediumReactionStrength: number; reserveReactionStrength: number;
  enemyOperationStrength: number } {
  const enemyUnits = providedEnemyUnits ?? world.units.filter((unit) =>
    unit.domain === "land" && unit.nationId === enemyId);
  const destinationCenter = getMesoById(world).get(destination)?.center;
  const averageRegionSpan = providedAverageRegionSpan ?? estimateAverageRegionSpan(world);
  const enemyOperationUnits = providedEnemyOperationUnits ?? new Set(world.offensiveOperations.operations
    .filter((operation) => operation.nationId === enemyId && operation.outcome === null)
    .flatMap((operation) => operation.assignedUnitIds));
  const balance = WORLD_BALANCE.unit.amphibiousAssault;
  const shortWindow = balance.beachheadSurvivalTicks * balance.reactionShortWindowFraction;
  const mediumWindow = balance.beachheadSurvivalTicks * balance.reactionMediumWindowFraction;
  let immediateDefenderStrength = 0;
  let shortReactionStrength = 0;
  let mediumReactionStrength = 0;
  let reserveReactionStrength = 0;
  let enemyOperationStrength = 0;
  for (const unit of enemyUnits) {
    const strength = getUnitCombatStrength(unit);
    if (unit.regionId === destination) { immediateDefenderStrength += strength; continue; }
    const center = getMesoById(world).get(unit.regionId)?.center;
    if (!center || !destinationCenter || !Number.isFinite(unit.moveTicksPerRegion)) continue;
    const directDistance = Math.hypot(center.x - destinationCenter.x, center.y - destinationCenter.y);
    const estimatedSegments = Math.max(1, Math.ceil(directDistance / averageRegionSpan));
    const progressTicks = Math.floor(Math.max(0, unit.moveProgressMs) / FAST_TICK_MS);
    const arrivalTicks = Math.max(0, estimatedSegments * getMoveTicksPerRegion(unit) - progressTicks);
    if (arrivalTicks > mediumWindow) continue;
    if (arrivalTicks <= shortWindow) shortReactionStrength += strength;
    else mediumReactionStrength += strength;
    if (world.strategicReserves.reserveNationByUnitId.get(unit.id) === enemyId) reserveReactionStrength += strength;
    if (enemyOperationUnits.has(unit.id)) enemyOperationStrength += strength;
  }
  const reactionStrength = shortReactionStrength * balance.reactionShortWeight +
    mediumReactionStrength * balance.reactionMediumWeight;
  return {
    immediateDefenderStrength, reactionStrength, shortReactionStrength, mediumReactionStrength,
    reserveReactionStrength, enemyOperationStrength,
    requiredStrength: Math.max(0.5,
      immediateDefenderStrength * balance.coastalDefenseMultiplier + reactionStrength),
  };
}

function createCapabilityDemand(world: WorldState, candidate: LandingCandidate,
  playerPlan?: AmphibiousCapabilityDemand["playerPlan"]): AmphibiousCapabilityDemand {
  const requirement = deriveForceRequirement(world, candidate.nationId, candidate.departure, candidate.requiredStrength, playerPlan?.unitCount);
  const demand: AmphibiousCapabilityDemand = {
    ...(playerPlan ? { playerPlan } : {}),
    id: `amphibious-capability-${world.amphibiousOperations.nextCapabilityDemandNumber++}`,
    nationId: candidate.nationId,
    enemyNationId: candidate.enemyId,
    departurePortId: candidate.departure,
    destinationPortId: candidate.destination,
    routeRegionIds: candidate.route,
    reasonFlags: candidate.reasons,
    desiredTransportCount: requirement.transportCount,
    desiredEscortCount: requirement.escortCount,
    desiredLandingUnitCount: requirement.landUnitCount,
    requiredLandingStrength: candidate.requiredStrength,
    observedCoastalStrength: candidate.coastalStrength,
    observedReserveStrength: candidate.reserveStrength,
    landingScore: candidate.score,
    strategicValue: candidate.strategicValue,
    immediateDefenderStrength: candidate.immediateDefenderStrength,
    reactionStrength: candidate.reactionStrength,
    shortReactionStrength: candidate.shortReactionStrength,
    mediumReactionStrength: candidate.mediumReactionStrength,
    selectedReason: candidate.selectedReason,
    targetTypes: candidate.targetTypes,
    assaultRatio: 0,
    launchReady: false,
    waitingReason: "assembling combat power",
    forceAssemblyDelayRecorded: false,
    priority: candidate.score,
    createdAtTick: world.time.fastTick,
    lastValidatedAtTick: world.time.fastTick,
    state: "waiting-transport",
    availableTransportCount: 0,
    availableEscortCount: 0,
    availableLandingUnitCount: 0,
    availableLandingStrength: 0,
    assignedTransportIds: [],
    assignedEscortIds: [],
    assignedLandingUnitIds: [],
    fleetLeaseStartedAtTick: null,
    fleetReachableAtTick: null,
    assemblyStartedAtTick: null,
    assemblyCompletedAtTick: null,
    assemblyEtaTicks: 0,
    initialAssemblyEtaTicks: 0,
    readyAtTick: null,
    operationCreatedAtTick: null,
    operationId: null,
    kind: candidate.kind,
    bridgeheadCampaignId: candidate.bridgeheadCampaignId,
    waveNumber: candidate.waveNumber,
  };
  world.amphibiousOperations.capabilityDemands.push(demand);
  refreshFleetReadinessTarget(world, demand);
  world.amphibiousOperations.capabilityDemandsCreated += 1;
  world.amphibiousOperations.version += 1;
  world.instrumentation?.incrementCounter("amphibious.capabilityDemands");
  return demand;
}

function applyCandidateToDemand(world: WorldState, demand: AmphibiousCapabilityDemand, candidate: LandingCandidate): void {
  const siteChanged = demand.destinationPortId !== candidate.destination;
  const departureChanged = demand.departurePortId !== candidate.departure;
  if (siteChanged) {
    world.amphibiousOperations.landingSiteChanges += 1;
    world.instrumentation?.incrementCounter("amphibious.landingSiteChanges");
  }
  if (departureChanged) releaseCapabilityAssignments(world, demand);
  demand.departurePortId = candidate.departure;
  demand.destinationPortId = candidate.destination;
  demand.routeRegionIds = candidate.route;
  demand.reasonFlags = candidate.reasons;
  demand.priority = candidate.score;
  demand.requiredLandingStrength = candidate.requiredStrength;
  demand.observedCoastalStrength = candidate.coastalStrength;
  demand.observedReserveStrength = candidate.reserveStrength;
  demand.landingScore = candidate.score;
  demand.strategicValue = candidate.strategicValue;
  demand.immediateDefenderStrength = candidate.immediateDefenderStrength;
  demand.reactionStrength = candidate.reactionStrength;
  demand.shortReactionStrength = candidate.shortReactionStrength;
  demand.mediumReactionStrength = candidate.mediumReactionStrength;
  demand.selectedReason = candidate.selectedReason;
  demand.targetTypes = candidate.targetTypes;
  const requirement = deriveForceRequirement(world, demand.nationId, demand.departurePortId,
    demand.requiredLandingStrength, demand.playerPlan?.unitCount);
  demand.desiredLandingUnitCount = requirement.landUnitCount;
  demand.desiredTransportCount = hasCompleteFleetLease(demand) ? demand.assignedTransportIds.length : requirement.transportCount;
  demand.desiredEscortCount = hasCompleteFleetLease(demand) ? demand.assignedEscortIds.length : requirement.escortCount;
  refreshFleetReadinessTarget(world, demand);
}

function refreshFleetReadinessTarget(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const targets = world.amphibiousOperations.fleetReadinessTargets;
  const existing = targets.find((target) => target.nationId === demand.nationId);
  if (existing) {
    existing.enemyNationId = demand.enemyNationId;
    existing.departurePortId = demand.departurePortId;
    existing.desiredTransportCount = Math.max(existing.desiredTransportCount, demand.desiredTransportCount);
    existing.desiredEscortCount = Math.max(existing.desiredEscortCount, demand.desiredEscortCount);
    existing.lastOpportunityAtTick = world.time.fastTick;
    return;
  }
  targets.push({
    nationId: demand.nationId,
    enemyNationId: demand.enemyNationId,
    departurePortId: demand.departurePortId,
    desiredTransportCount: demand.desiredTransportCount,
    desiredEscortCount: demand.desiredEscortCount,
    lastOpportunityAtTick: world.time.fastTick,
  });
}

function refreshCapabilityProgress(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const unitById = getUnitIndex(world);
  const leaseTransports = demand.assignedTransportIds.filter((id) => {
    const unit = unitById.get(id);
    return isOperationalTransport(unit, demand.nationId) && Number.isFinite(unit!.moveTicksPerRegion) &&
      getCachedMaritimePositioningSegments(world, unit!.regionId, demand.departurePortId) !== null;
  });
  const leaseEscorts = demand.assignedEscortIds.filter((id) => {
    const unit = unitById.get(id);
    return isOperationalCombatShip(unit, demand.nationId) && Number.isFinite(unit!.moveTicksPerRegion) &&
      getCachedMaritimePositioningSegments(world, unit!.regionId, demand.departurePortId) !== null;
  });
  const leaseStillComplete = leaseTransports.length === demand.desiredTransportCount &&
    leaseEscorts.length === demand.desiredEscortCount;
  if (!leaseStillComplete) releaseFleetLease(world, demand);
  else {
    demand.assignedTransportIds = leaseTransports;
    demand.assignedEscortIds = leaseEscorts;
  }
  rebuildOwnership(world);
  const leasedCapacity = getFleetTransportCapacity(leaseTransports.map((id) => unitById.get(id)!));
  const landingForce = selectLandingForce(world, demand, leaseStillComplete ? leasedCapacity : 0);
  const selectedLandingUnits = landingForce.units;
  const previousState = demand.state;
  demand.availableTransportCount = demand.assignedTransportIds.length;
  demand.availableEscortCount = demand.assignedEscortIds.length;
  demand.availableLandingUnitCount = selectedLandingUnits.length;
  demand.availableLandingStrength = landingForce.strength;
  demand.assaultRatio = demand.requiredLandingStrength > 0
    ? demand.availableLandingStrength / demand.requiredLandingStrength : 0;
  demand.lastValidatedAtTick = world.time.fastTick;
  const forceReady = demand.availableLandingUnitCount > 0 &&
    (demand.playerPlan ? demand.availableLandingUnitCount === demand.playerPlan.unitCount
      : demand.availableLandingStrength >= demand.requiredLandingStrength);
  if (forceReady) demand.desiredLandingUnitCount = demand.availableLandingUnitCount;
  const opportunityWindow = estimateOpportunityWindow(world, demand.nationId, demand.enemyNationId).ticks;
  const emergencyForceReady = !demand.playerPlan && opportunityWindow <= WORLD_BALANCE.unit.amphibiousAssault.emergencyWindowTicks &&
    demand.assaultRatio >= WORLD_BALANCE.unit.amphibiousAssault.emergencyMinimumAssaultRatio;
  const reinforcementForceReady = demand.kind === "bridgehead-reinforcement" &&
    demand.availableLandingUnitCount > 0 && demand.assaultRatio >= 0.35;
  const launchForceReady = forceReady || emergencyForceReady || reinforcementForceReady;
  // Reinforcement already permits a reduced, immediately useful wave. Size its
  // fleet to that accepted wave, then lease that complete fleet atomically.
  if (reinforcementForceReady && !forceReady) {
    demand.desiredLandingUnitCount = demand.availableLandingUnitCount;
    demand.desiredTransportCount = Math.max(1, Math.ceil(demand.availableLandingUnitCount /
      getDesignTransportCapacity(getNationalDesign(world, demand.nationId, "TransportShip"))));
    demand.desiredEscortCount = Math.max(1, Math.ceil(demand.desiredTransportCount /
      Math.max(1, WORLD_BALANCE.unit.amphibiousAssault.escortsPerTransports)));
  }
  if (hasCompleteFleetLease(demand) && (!launchForceReady || leasedCapacity < demand.availableLandingUnitCount)) {
    // Re-evaluate the lease when the current fleet cannot carry the assault force.
    releaseFleetLease(world, demand);
    rebuildOwnership(world);
  }
  if (!hasCompleteFleetLease(demand) && launchForceReady) {
    const transports = findAvailableTransports(world, demand.nationId, demand.departurePortId);
    const escorts = findAvailableEscorts(world, demand.nationId, demand.departurePortId);
    demand.availableTransportCount = transports.length;
    demand.availableEscortCount = escorts.length;
    attemptFleetLease(world, demand, transports, escorts, selectedLandingUnits.length);
  } else if (!hasCompleteFleetLease(demand)) {
    demand.availableTransportCount = findAvailableTransports(world, demand.nationId, demand.departurePortId).length;
    demand.availableEscortCount = findAvailableEscorts(world, demand.nationId, demand.departurePortId).length;
  }
  const fleetReachable = hasCompleteFleetLease(demand);
  const emergencyReady = emergencyForceReady &&
    fleetReachable && getFleetTransportCapacity(demand.assignedTransportIds.flatMap((id) => { const unit = unitById.get(id); return unit ? [unit] : []; })) >= demand.availableLandingUnitCount &&
    demand.availableEscortCount >= Math.min(demand.desiredEscortCount, demand.availableTransportCount);
  const reinforcementReady = reinforcementForceReady && fleetReachable &&
    getFleetTransportCapacity(demand.assignedTransportIds.flatMap((id) => { const unit = unitById.get(id); return unit ? [unit] : []; })) >= demand.availableLandingUnitCount &&
    demand.availableEscortCount >= Math.min(demand.desiredEscortCount, demand.availableTransportCount);
  demand.launchReady = fleetReachable && forceReady || emergencyReady || reinforcementReady;
  assignLandingForce(world, demand, demand.launchReady ? selectedLandingUnits : [], unitById);
  if (!fleetReachable || !forceReady) {
    if (emergencyReady || reinforcementReady) {
      demand.waitingReason = null;
      startAssembly(world, demand, unitById);
      completeAssemblyIfReady(world, demand, unitById);
    } else {
      demand.state = demand.availableTransportCount < demand.desiredTransportCount ? "waiting-transport"
        : demand.availableEscortCount < demand.desiredEscortCount ? "waiting-escort" : "waiting-landing-force";
      demand.waitingReason = demand.state === "waiting-transport" ? "waiting for transport capacity"
        : demand.state === "waiting-escort" ? "waiting for escorts" : "assembling combat power";
      if (demand.state === "waiting-landing-force" && !demand.forceAssemblyDelayRecorded) {
        demand.forceAssemblyDelayRecorded = true;
        world.amphibiousOperations.launchesDelayedForForceAssembly += 1;
      }
    }
  } else {
    demand.waitingReason = null;
    startAssembly(world, demand, unitById);
    completeAssemblyIfReady(world, demand, unitById);
  }
  refreshFleetReadinessTarget(world, demand);
  rebuildOwnership(world);
  if (previousState !== demand.state || demand.state !== "ready") {
    world.amphibiousOperations.version += 1;
  }
}

function assignLandingForce(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  units: UnitState[],
  unitById: ReadonlyMap<UnitId, UnitState>,
): void {
  const previous = new Set(demand.assignedLandingUnitIds);
  demand.assignedLandingUnitIds = units.map((unit) => unit.id);
  for (const unit of units) {
    previous.delete(unit.id);
    releaseUnitFromFrontAllocation(world, unit.id);
    if (unit.regionId !== demand.departurePortId) unit.moveTargetId = demand.departurePortId;
  }
  for (const id of previous) {
    const unit = unitById.get(id);
    if (unit?.moveTargetId === demand.departurePortId) resetMovement(unit);
  }
}

function hasCompleteFleetLease(demand: AmphibiousCapabilityDemand): boolean {
  return demand.assignedTransportIds.length === demand.desiredTransportCount &&
    demand.assignedEscortIds.length === demand.desiredEscortCount;
}

function attemptFleetLease(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  transports: readonly UnitState[],
  escorts: readonly UnitState[],
  required: number,
): void {
  const state = world.amphibiousOperations;
  state.fleetLeaseAttempts += 1;
  const chosen: UnitState[] = [];
  for (const transport of transports) { chosen.push(transport); if (getFleetTransportCapacity(chosen) >= required) break; }
  const capacity = getFleetTransportCapacity(chosen);
  const neededEscorts = Math.max(1, Math.ceil(chosen.length / Math.max(1, WORLD_BALANCE.unit.amphibiousAssault.escortsPerTransports)));
  if (capacity >= required && chosen.length && escorts.length >= neededEscorts) {
    demand.desiredTransportCount = chosen.length; demand.desiredEscortCount = neededEscorts;
    demand.assignedTransportIds = chosen.map((unit) => unit.id);
    demand.assignedEscortIds = escorts.slice(0, neededEscorts).map((unit) => unit.id);
    demand.availableTransportCount = demand.assignedTransportIds.length;
    demand.availableEscortCount = demand.assignedEscortIds.length;
    demand.fleetLeaseStartedAtTick = world.time.fastTick;
    state.successfulFleetLeases += 1;
    return;
  }
  if (capacity < required) {
    demand.desiredTransportCount = Math.max(demand.desiredTransportCount, transports.length + Math.ceil((required - capacity) /
      getDesignTransportCapacity(getNationalDesign(world, demand.nationId, "TransportShip"))));
    demand.desiredEscortCount = Math.max(1, Math.ceil(demand.desiredTransportCount / Math.max(1, WORLD_BALANCE.unit.amphibiousAssault.escortsPerTransports)));
  }
  state.failedFleetLeaseAttempts += 1;
  if (transports.length > 0 || escorts.length > 0) {
    state.partialFleetReservationsPrevented += 1;
    state.fleetContentionEvents += 1;
  }
}

function startAssembly(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  unitById: ReadonlyMap<UnitId, UnitState>,
): void {
  const currentEtaTicks = estimateAssemblyTicks(world, demand, unitById);
  if (demand.fleetReachableAtTick === null) {
    demand.fleetReachableAtTick = world.time.fastTick;
    world.amphibiousOperations.fleetReachableCount += 1;
    world.instrumentation?.incrementCounter("amphibious.fleetReachable");
  }
  if (demand.assemblyStartedAtTick === null) {
    demand.assemblyStartedAtTick = world.time.fastTick;
    demand.initialAssemblyEtaTicks = currentEtaTicks;
    world.amphibiousOperations.fleetAssemblyCount += 1;
    world.amphibiousOperations.assemblyEtaSamples += 1;
    world.amphibiousOperations.totalAssemblyEtaTicks += demand.initialAssemblyEtaTicks;
    world.amphibiousOperations.positioningTicksRemovedSamples += 1;
    world.amphibiousOperations.totalPositioningTicksRemoved += demand.initialAssemblyEtaTicks;
    world.instrumentation?.incrementCounter("amphibious.fleetAssembly");
  }
  demand.assemblyEtaTicks = currentEtaTicks;
  demand.state = "assembling";
}

function estimateAssemblyTicks(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  unitById: ReadonlyMap<UnitId, UnitState>,
): number {
  const distance = getControlledDistanceField(world, demand.nationId, [demand.departurePortId]).distanceByRegionId;
  let maximum = 0;
  for (const id of demand.assignedLandingUnitIds) {
    const unit = unitById.get(id);
    if (unit) maximum = Math.max(maximum, (distance.get(unit.regionId) ?? 0) * getMoveTicksPerRegion(unit));
  }
  for (const id of [...demand.assignedTransportIds, ...demand.assignedEscortIds]) {
    const unit = unitById.get(id);
    if (!unit) continue;
    maximum = Math.max(maximum, positioningTicks(unit,
      getCachedMaritimePositioningSegments(world, unit.regionId, demand.departurePortId)));
  }
  return maximum;
}

function completeAssemblyIfReady(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  unitById: ReadonlyMap<UnitId, UnitState>,
): void {
  const allIds = [...demand.assignedTransportIds, ...demand.assignedEscortIds, ...demand.assignedLandingUnitIds];
  if (allIds.length === 0 || !allIds.every((id) => unitById.get(id)?.regionId === demand.departurePortId)) return;
  demand.state = "ready";
  demand.launchReady = true;
  demand.waitingReason = null;
  demand.assemblyEtaTicks = 0;
  if (demand.readyAtTick !== null) return;
  demand.readyAtTick = world.time.fastTick;
  demand.assemblyCompletedAtTick = world.time.fastTick;
  const state = world.amphibiousOperations;
  state.fleetBuildLatencySamples += 1;
  state.totalFleetBuildLatencyTicks += Math.max(0, world.time.fastTick - demand.createdAtTick);
  state.assemblyDurationSamples += 1;
  state.totalAssemblyDurationTicks += Math.max(0, world.time.fastTick - (demand.assemblyStartedAtTick ?? world.time.fastTick));
  state.assemblySuccesses += 1;
  state.fleetReadyCount += 1;
  state.version += 1;
  world.instrumentation?.incrementCounter("amphibious.assemblySuccess");
  world.instrumentation?.incrementCounter("amphibious.fleetReady");
}

function expireCapabilityDemand(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const validationPhase: AmphibiousValidationPhase = demand.state === "assembling" ? "assembly" : "planning";
  releaseCapabilityAssignments(world, demand);
  demand.state = "expired";
  demand.lastValidatedAtTick = world.time.fastTick;
  world.amphibiousOperations.capabilityDemandsExpired += 1;
  if (validationPhase === "assembly") world.amphibiousOperations.assemblyFailures += 1;
  else world.amphibiousOperations.planningFailures += 1;
  world.instrumentation?.incrementCounter(validationPhase === "assembly"
    ? "amphibious.validationFailure.assembly"
    : "amphibious.validationFailure.planning");
  recordCapabilityWait(world, demand);
  world.amphibiousOperations.version += 1;
  world.instrumentation?.incrementCounter("amphibious.capabilityExpired");
}

function recordCapabilityWait(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  world.amphibiousOperations.capabilityDemandWaitSamples += 1;
  world.amphibiousOperations.totalCapabilityDemandWaitingTicks +=
    Math.max(0, world.time.fastTick - demand.createdAtTick);
}

function createOperationForDemand(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  candidate: LandingCandidate,
): AmphibiousOperation | null {
  const operation = createOperation(world, demand, candidate);
  if (!operation) return null;
  demand.operationId = operation.id;
  demand.operationCreatedAtTick = world.time.fastTick;
  demand.state = "ready";
  world.amphibiousOperations.capabilityDemandsSatisfied += 1;
  world.amphibiousOperations.operationCreationLatencySamples += 1;
  world.amphibiousOperations.totalOperationCreationLatencyTicks +=
    Math.max(0, world.time.fastTick - demand.createdAtTick);
  recordCapabilityWait(world, demand);
  world.instrumentation?.incrementCounter("amphibious.capabilitySatisfied");
  return operation;
}

function createOperation(world: WorldState, demand: AmphibiousCapabilityDemand, candidate: LandingCandidate): AmphibiousOperation | null {
  const unitById = getUnitIndex(world);
  const transports = demand.assignedTransportIds.map((id) => unitById.get(id))
    .filter((unit): unit is UnitState => !!unit);
  const units = demand.assignedLandingUnitIds.map((id) => unitById.get(id)).filter((unit): unit is UnitState => !!unit);
  const strength = units.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
  const emergencyReady = estimateOpportunityWindow(world, candidate.nationId, candidate.enemyId).ticks <=
    WORLD_BALANCE.unit.amphibiousAssault.emergencyWindowTicks &&
    strength / Math.max(0.5, demand.requiredLandingStrength) >=
      WORLD_BALANCE.unit.amphibiousAssault.emergencyMinimumAssaultRatio;
  const reinforcementReady = demand.kind === "bridgehead-reinforcement" &&
    strength / Math.max(0.5, demand.requiredLandingStrength) >= 0.35;
  const escorts = demand.assignedEscortIds.map((id) => unitById.get(id))
    .filter((unit): unit is UnitState => !!unit);
  const transportsPresent = transports.length > 0 && getFleetTransportCapacity(transports) >= units.length;
  const transportsOperational = transports.every((transport) => isOperationalTransport(transport, candidate.nationId) &&
    Number.isFinite(transport.moveTicksPerRegion));
  const transportsAtDeparture = transports.every((transport) => transport.regionId === candidate.departure);
  const landingForceSufficient = units.length > 0 &&
    (demand.playerPlan ? units.length === demand.playerPlan.unitCount
      : strength >= demand.requiredLandingStrength || emergencyReady || reinforcementReady);
  const escortsSufficient = escorts.length >= Math.min(demand.desiredEscortCount, transports.length);
  const escortsOperational = escorts.every((escort) => isOperationalCombatShip(escort, candidate.nationId) &&
    Number.isFinite(escort.moveTicksPerRegion));
  const escortsAtDeparture = escorts.every((escort) => escort.regionId === candidate.departure);
  const landForceAtDeparture = units.every((unit) => unit.regionId === candidate.departure);
  const prerequisitesSatisfied = transportsPresent && transportsOperational && transportsAtDeparture && landingForceSufficient &&
    escortsSufficient && escortsOperational && escortsAtDeparture && landForceAtDeparture;
  const feasibilityAssessment = prerequisitesSatisfied ? assessLaunchFeasibility(world, candidate, transports, escorts) : null;
  const feasibility = feasibilityAssessment?.feasibility ?? null;
  const activeOperationConflictCount = world.amphibiousOperations.operations.filter((operation) =>
    operation.nationId === demand.nationId && operation.id !== demand.operationId &&
    operation.phase !== "landed" && operation.phase !== "cancelled").length;
  reportOperationConnection({
    demandId: demand.id, tick: world.time.fastTick, stage: "operation-creation",
    gates: {
      transportsPresent, transportsOperational, transportsAtDeparture,
      landingForceSufficient, landForceAtDeparture, escortsSufficient, escortsOperational, escortsAtDeparture,
      assignedTransportCount: transports.length, requiredTransportCount: demand.desiredTransportCount,
      assignedEscortCount: escorts.length, requiredEscortCount: demand.desiredEscortCount,
      assignedLandingUnitCount: units.length, requiredLandingUnitCount: demand.desiredLandingUnitCount,
      assignedLandingStrength: strength, requiredLandingStrength: demand.requiredLandingStrength,
      routeStoredValid: isStoredRouteValid(world, candidate.route, candidate.departure, candidate.destination),
      departurePortControlled: isEffectivelyControlledPort(world, candidate.nationId, candidate.departure),
      destinationPortValid: candidate.kind === "bridgehead-reinforcement"
        ? world.amphibiousOperations.bridgeheadCampaigns.some((campaign) => campaign.id === demand.bridgeheadCampaignId &&
          campaign.status === "active") && (isEffectivelyControlledPort(world, candidate.nationId, candidate.destination) ||
          isValidLandingSite(world, candidate.nationId, candidate.enemyId, candidate.destination))
        : isValidLandingSite(world, candidate.nationId, candidate.enemyId, candidate.destination),
      completeFleetLease: hasCompleteFleetLease(demand), activeOperationConflictCount,
      feasibilityAccepted: feasibility?.accepted ?? null,
    },
    failedGates: [
      ...(!transportsPresent ? ["no-assigned-transports"] : []),
      ...(!transportsOperational ? ["transport-not-operational"] : []),
      ...(!transportsAtDeparture ? ["transport-not-at-departure"] : []),
      ...(!landingForceSufficient ? ["landing-force-insufficient"] : []),
      ...(!escortsSufficient ? ["escort-count-insufficient"] : []),
      ...(!escortsOperational ? ["escort-not-operational"] : []),
      ...(!escortsAtDeparture ? ["escort-not-at-departure"] : []),
      ...(!landForceAtDeparture ? ["land-force-not-at-departure"] : []),
      ...(!isStoredRouteValid(world, candidate.route, candidate.departure, candidate.destination) ? ["route-invalid"] : []),
      ...(!isEffectivelyControlledPort(world, candidate.nationId, candidate.departure) ? ["departure-port-not-controlled"] : []),
      ...(!hasCompleteFleetLease(demand) ? ["fleet-lease-incomplete"] : []),
      ...(feasibility !== null && !feasibility.accepted ? [`launch-feasibility:${feasibility.reason}`] : []),
    ],
    launchFeasibility: feasibilityAssessment?.diagnostic,
  });
  if (!transportsPresent || !transportsOperational || !transportsAtDeparture) return null;
  if (!landingForceSufficient) return null;
  if (!escortsSufficient || !escortsOperational || !escortsAtDeparture) return null;
  if (!landForceAtDeparture) return null;
  const acceptedFeasibility = feasibility!;
  recordFeasibilitySample(world, acceptedFeasibility);
  if (!acceptedFeasibility.accepted && !demand.playerPlan) {
    world.amphibiousOperations.operationsRejected += 1;
    world.amphibiousOperations.launchRejections.push({
      ...acceptedFeasibility, nationId: candidate.nationId, enemyNationId: candidate.enemyId,
      departurePortId: candidate.departure, destinationPortId: candidate.destination,
      falsePositiveEvaluated: false,
    });
    if (demand.kind === "landing") {
      expireCapabilityDemand(world, demand);
      rebuildOwnership(world);
    } else {
      world.amphibiousOperations.version += 1;
    }
    return null;
  }
  for (const unit of units) releaseUnitFromFrontAllocation(world, unit.id);
  const operation: AmphibiousOperation = { id: `amphibious-operation-${world.amphibiousOperations.nextOperationNumber++}`,
    capabilityDemandId: demand.id, fleetReadyAtTick: demand.readyAtTick ?? world.time.fastTick,
    nationId: candidate.nationId, enemyNationId: candidate.enemyId, phase: "preparing",
    departurePortId: candidate.departure, destinationPortId: candidate.destination,
    routeRegionIds: candidate.route, assignedUnitIds: units.map((u) => u.id),
    transportIds: transports.map((transport) => transport.id), transportId: transports[0]!.id,
    escortIds: escorts.map((escort) => escort.id), requiredEscortCount: escorts.length,
    convoyId: null, convoyIds: [], requiredStrength: demand.requiredLandingStrength, assignedStrength: strength,
    manifest: units.map((u) => ({ unitId: u.id, departurePortId: candidate.departure,
      controlledDistance: 0, estimatedArrivalTick: world.time.fastTick,
      strength: getUnitCombatStrength(u), arrivedAtTick: world.time.fastTick })), preparationLeaseStartedAtTick: world.time.fastTick,
    preparationLeaseEndedAtTick: null, phaseStartedAtTick: world.time.fastTick, completedAtTick: null,
    cancellationReason: null, reasonFlags: candidate.reasons,
    landingScore: candidate.score, strategicValue: candidate.strategicValue,
    immediateDefenderStrength: candidate.immediateDefenderStrength,
    reactionStrength: candidate.reactionStrength, selectedReason: candidate.selectedReason,
    targetTypes: candidate.targetTypes,
    launchFeasibility: acceptedFeasibility, launchedAtTick: null,
    beachheadOutcome: "pending", beachheadEvaluatedAtTick: null,
    kind: demand.kind, bridgeheadCampaignId: demand.bridgeheadCampaignId,
    waveNumber: demand.waveNumber };
  world.amphibiousOperations.operations.push(operation); world.amphibiousOperations.landingPlans += 1;
  world.amphibiousOperations.operationsAccepted += 1;
  world.amphibiousOperations.transportAssignments += transports.length;
  const state = world.amphibiousOperations;
  state.assaultStrengthSamples += 1;
  state.totalRequiredAssaultStrength += demand.requiredLandingStrength;
  state.totalAssignedAssaultStrength += strength;
  state.utilizationSamples += 1;
  state.totalTransportUtilization += units.length /
    Math.max(1, getFleetTransportCapacity(transports));
  state.totalEscortUtilization += demand.desiredEscortCount / Math.max(1, escorts.length);
  state.landingSiteSamples += 1;
  state.totalLandingScore += candidate.score;
  state.totalStrategicValue += candidate.strategicValue;
  state.totalImmediateDefenderStrength += candidate.immediateDefenderStrength;
  state.totalReactionStrength += candidate.reactionStrength;
  if (candidate.targetTypes.includes("capital")) state.capitalTargets += 1;
  if (candidate.targetTypes.includes("port")) state.portTargets += 1;
  if (candidate.targetTypes.includes("strategic-city")) state.strategicCityTargets += 1;
  world.amphibiousOperations.version += 1;
  world.instrumentation?.incrementCounter("amphibious.landingPlans");
  return operation;
}

export interface AmphibiousValidationResult {
  phase: AmphibiousValidationPhase;
  owner: AmphibiousValidationOwner;
  failures: AmphibiousCancellationReason[];
}

export function getAmphibiousOperationValidation(
  world: WorldState,
  op: AmphibiousOperation,
  providedUnits?: ReadonlyMap<UnitId, UnitState>,
): AmphibiousValidationResult {
  const units = providedUnits ?? getUnitIndex(world);
  const transports = op.transportIds.map((id) => units.get(id));
  const atDestination = op.phase === "transporting" && transports.length > 0 &&
    transports.every((transport) => transport?.regionId === op.destinationPortId);
  const phase: AmphibiousValidationPhase = op.phase === "transporting"
    ? atDestination ? "landing" : "voyage"
    : "ready";
  const owner: AmphibiousValidationOwner = phase === "voyage" ? "convoy"
    : phase === "landing" ? "landing" : "operation-readiness";
  const failures: AmphibiousCancellationReason[] = [];
  if (!isAtWar(op.nationId, op.enemyNationId, buildWarAdjacency(world.wars))) failures.push("war-ended");
  if (phase === "ready" && !isEffectivelyControlledPort(world, op.nationId, op.departurePortId)) {
    failures.push("departure-port-lost");
  }
  const destinationValid = op.kind === "bridgehead-reinforcement"
    ? isValidReinforcementDestination(world, op)
    : isValidLandingSite(world, op.nationId, op.enemyNationId, op.destinationPortId);
  if (!destinationValid) failures.push("target-invalid");
  if ((phase === "ready" || phase === "voyage") &&
    !isStoredRouteValid(world, op.routeRegionIds, op.departurePortId, op.destinationPortId)) {
    failures.push("route-invalid");
  }
  if (transports.some((transport) => !isOperationalTransport(transport, op.nationId))) failures.push("transport-lost");
  if (phase === "ready" && op.escortIds.some((id) => !isOperationalCombatShip(units.get(id), op.nationId))) {
    failures.push("escort-lost");
  }
  const liveForce = op.phase === "escort-wait" || op.phase === "transporting"
    ? transports.flatMap((transport) => transport?.cargoUnits ?? [])
    : op.assignedUnitIds.map((id) => units.get(id)).filter(Boolean);
  if (liveForce.length === 0) failures.push("force-lost");
  if (getFleetTransportCapacity(transports.filter((unit): unit is UnitState => !!unit)) < liveForce.length) failures.push("transport-capacity");
  if (phase === "ready") {
    const forceAssembled = op.phase === "escort-wait"
      ? liveForce.length > 0
      : op.assignedUnitIds.every((id) => units.get(id)?.regionId === op.departurePortId);
    const fleetAssembled = transports.every((transport) => transport?.regionId === op.departurePortId) &&
      op.escortIds.every((id) => units.get(id)?.regionId === op.departurePortId);
    if (!forceAssembled || !fleetAssembled) failures.push("assets-not-assembled");
  }
  if (phase === "ready" && (op.phase === "preparing" || op.phase === "embarking") &&
    world.time.fastTick - op.preparationLeaseStartedAtTick > PREPARATION_TIMEOUT_TICKS) {
    failures.push("preparation-timeout");
  }
  if (phase === "voyage") {
    const convoys = op.convoyIds.map((id) => world.supplyAssessment.convoys.convoyById.get(id));
    if (convoys.length !== op.transportIds.length || convoys.some((convoy) => !convoy || convoy.mission !== "amphibious")) {
      failures.push("convoy-lost");
    } else if (convoys.some((convoy) => !routesEqual(convoy!.route.waypointIds, op.routeRegionIds))) {
      failures.push("route-invalid");
    }
  }
  return { phase, owner, failures: [...new Set(failures)] };
}

/** Agreed withdrawal preserves embarked troops instead of treating peace as a lost landing. */
export function withdrawAmphibiousOperationsForPeace(world: WorldState, a: NationId, b: NationId, survivor?: NationId): void {
  const applies = (nation: NationId, enemy: NationId) =>
    (!survivor || nation === survivor) && ((nation === a && enemy === b) || (nation === b && enemy === a));
  let units: Map<UnitId, UnitState> | undefined;
  let changed = false;
  for (const op of world.amphibiousOperations.operations) {
    if (op.phase === "landed" || op.phase === "cancelled" ||
      !applies(op.nationId, op.enemyNationId)) continue;
    const home = world.nations.find((nation) => nation.id === op.nationId)?.capitalMesoId;
    if (!home) continue;
    units ??= new Map(getUnitIndex(world));
    for (const transportId of op.transportIds) {
      const transport = units.get(transportId);
      if (!transport) continue;
      for (const cargo of transport.cargoUnits) {
        cargo.regionId = home; resetMovement(cargo);
        if (!units.has(cargo.id)) { world.units.push(cargo); units.set(cargo.id, cargo); }
      }
      transport.cargoUnits = [];
    }
    cancelOperation(world, op, "war-ended", "voyage", units, "withdrawal");
    changed = true;
  }
  for (const demand of world.amphibiousOperations.capabilityDemands) {
    if (applies(demand.nationId, demand.enemyNationId) && demand.state !== "cancelled" && demand.state !== "expired") {
      demand.state = "cancelled";
      changed = true;
    }
  }
  if (changed) rebuildOwnership(world);
}

/** Release old command assignments while leaving troops aboard the inherited transports. */
export function cancelIntegratedAmphibiousOperations(world: WorldState, nationId: NationId): void {
  const state = world.amphibiousOperations;
  const active = state.operations.filter((op) => op.nationId === nationId && op.phase !== "landed" && op.phase !== "cancelled");
  if (active.length) {
    const units = getUnitIndex(world);
    for (const op of active) cancelOperation(world, op, "war-ended", "voyage", units, "inheritance");
  }
  let cancelledDemand = false;
  for (const demand of state.capabilityDemands) {
    if (demand.nationId !== nationId || demand.state === "cancelled" || demand.state === "expired") continue;
    demand.state = "cancelled";
    cancelledDemand = true;
  }
  if (cancelledDemand) state.version++;
  if (active.length || cancelledDemand) rebuildOwnership(world);
}

function cancelOperation(world: WorldState, op: AmphibiousOperation, reason: AmphibiousCancellationReason, phase: AmphibiousValidationPhase, units: ReadonlyMap<UnitId, UnitState>, resolution: "failure" | "withdrawal" | "inheritance" = "failure"): void {
  const transports = op.transportIds.map((id) => units.get(id)).filter((unit): unit is UnitState => !!unit);
  for (const transport of transports) if (resolution !== "inheritance" && transport.cargoUnits.length) {
    const region = getMesoById(world).get(transport.regionId);
    if (region?.type !== "sea" && getOwnerByMesoId(world).get(transport.regionId) === op.nationId) {
      for (const unit of transport.cargoUnits) { unit.regionId = transport.regionId; resetMovement(unit); world.units.push(unit); }
    }
    // At sea, cancellation is a failed landing; cargo is lost rather than teleported.
    transport.cargoUnits = [];
  }
  for (const id of [...op.assignedUnitIds, ...op.transportIds, ...op.escortIds]) { const unit = units.get(id); if (unit) resetMovement(unit); }
  for (const convoyId of op.convoyIds) removeAmphibiousConvoy(world, convoyId);
  op.phase = "cancelled"; op.cancellationReason = reason; op.completedAtTick = world.time.fastTick;
  reportLifecycle(world, op, "cancelled", reason);
  op.preparationLeaseEndedAtTick ??= world.time.fastTick;
  world.amphibiousOperations.cancelledPlans += 1;
  if (resolution === "failure") {
    world.amphibiousOperations.failedLandings += 1;
    if (phase === "ready") world.amphibiousOperations.readyFailures += 1;
    else if (phase === "voyage") world.amphibiousOperations.voyageFailures += 1;
    else if (phase === "landing") world.amphibiousOperations.landingFailures += 1;
    if (reason === "departure-port-lost") world.amphibiousOperations.departurePortCancellations += 1;
    world.amphibiousOperations.totalCancellationAgeTicks += Math.max(0, world.time.fastTick - op.preparationLeaseStartedAtTick);
    if (reason === "war-ended" || reason === "target-invalid" || reason === "departure-port-lost" || reason === "preparation-timeout") {
      world.amphibiousOperations.falseNegativeCount += 1;
    }
    if (reason === "transport-lost") world.amphibiousOperations.transportLosses += 1;
    if (phase === "ready") world.instrumentation?.incrementCounter("amphibious.validationFailure.ready");
    else if (phase === "voyage") world.instrumentation?.incrementCounter("amphibious.validationFailure.voyage");
    else if (phase === "landing") world.instrumentation?.incrementCounter("amphibious.validationFailure.landing");
    if (reason === "departure-port-lost") world.instrumentation?.incrementCounter("amphibious.departurePortCancellation");
  }
  world.amphibiousOperations.version += 1;
}

function completeOperation(world: WorldState, op: AmphibiousOperation): void {
  for (const convoyId of op.convoyIds) removeAmphibiousConvoy(world, convoyId);
  op.phase = "landed"; op.completedAtTick = world.time.fastTick;
  if (op.kind === "bridgehead-reinforcement") {
    op.beachheadOutcome = "success";
    op.beachheadEvaluatedAtTick = world.time.fastTick;
  }
  world.amphibiousOperations.completedLandings += 1;
  world.amphibiousOperations.version += 1;
}

function evaluateBeachheads(world: WorldState): void {
  const liveUnits = new Map(world.units.filter((unit) => unit.domain === "land" && unit.manpower > 0)
    .map((unit) => [unit.id, unit]));
  const neighborsById = getNeighborsById(world);
  const ownerById = getOwnerByMesoId(world);
  const survivalThreshold = WORLD_BALANCE.unit.amphibiousAssault.beachheadSurvivalTicks;
  for (const operation of world.amphibiousOperations.operations) {
    if (operation.phase !== "landed" || operation.beachheadOutcome !== "pending" ||
      operation.completedAtTick === null) continue;
    const survivalTicks = Math.max(0, world.time.fastTick - operation.completedAtTick);
    const survivors = operation.assignedUnitIds.map((id) => liveUnits.get(id))
      .filter((unit): unit is UnitState => !!unit);
    if (survivors.length > 0 && survivalTicks < survivalThreshold) continue;
    const beachheadRegions = new Set([
      operation.destinationPortId,
      ...(neighborsById.get(operation.destinationPortId) ?? []),
    ]);
    const held = ownerById.get(operation.destinationPortId) === operation.nationId ||
      survivors.some((unit) => beachheadRegions.has(unit.regionId));
    operation.beachheadOutcome = held ? "success" : "failure";
    operation.beachheadEvaluatedAtTick = world.time.fastTick;
    const state = world.amphibiousOperations;
    state.beachheadSurvivalSamples += 1;
    state.totalBeachheadSurvivalTicks += survivalTicks;
    if (held) {
      state.successfulBeachheads += 1;
      if (operation.targetTypes.includes("capital")) state.successfulCapitalBeachheads += 1;
      if (operation.targetTypes.includes("port")) state.successfulPortBeachheads += 1;
      if (operation.targetTypes.includes("strategic-city")) state.successfulStrategicCityBeachheads += 1;
      world.instrumentation?.incrementCounter("amphibious.successfulBeachheads");
      createBridgeheadCampaign(world, operation);
    } else {
      state.failedBeachheads += 1;
    }
    state.version += 1;
  }
}

function createBridgeheadCampaign(world: WorldState, operation: AmphibiousOperation): void {
  if (operation.kind !== "landing" || world.amphibiousOperations.bridgeheadCampaigns.some((campaign) =>
    campaign.originOperationId === operation.id)) return;
  const operationalRegionIds = getBridgeheadOperationalRegions(world, operation.nationId,
    operation.destinationPortId, operation.assignedUnitIds);
  const currentStrength = getOperationalAreaStrength(world, operation.nationId, operationalRegionIds);
  const initialBridgeheadStrength = Math.max(0.5, currentStrength, operation.assignedStrength);
  const desiredStrength = currentStrength + Math.max(initialBridgeheadStrength, operation.requiredStrength);
  world.amphibiousOperations.bridgeheadCampaigns.push({
    id: `bridgehead-campaign-${world.amphibiousOperations.nextBridgeheadCampaignNumber++}`,
    nationId: operation.nationId,
    enemyNationId: operation.enemyNationId,
    originOperationId: operation.id,
    departurePortId: operation.departurePortId,
    destinationPortId: operation.destinationPortId,
    routeRegionIds: [...operation.routeRegionIds],
    operationalRegionIds,
    initialOperationalRegionIds: [...operationalRegionIds],
    campaignUnitIds: [...operation.assignedUnitIds],
    status: "active",
    completionReason: null,
    createdAtTick: world.time.fastTick,
    updatedAtTick: world.time.fastTick,
    desiredStrength,
    initialBridgeheadStrength,
    currentStrength,
    reinforcementDeficit: Math.max(0, desiredStrength - currentStrength),
    currentTransportCapacity: 0,
    currentEscortCapacity: 0,
    supplyStatus: getBridgeheadSupplyStatus(world, operation.destinationPortId),
    currentWave: 0,
    completedWaves: 0,
    activeDemandId: null,
    activeOperationId: null,
    pendingTransportCount: 0,
    pendingEscortCount: 0,
    campaignPriority: 100,
    expansionScore: 0,
    operationalObjectiveId: null,
    maximumStrength: currentStrength,
    regionsCaptured: 0,
    citiesCaptured: 0,
    portsCaptured: 0,
    lastWaveCompletedAtTick: null,
    waitingReason: "creating reinforcement demand",
  });
  world.amphibiousOperations.version += 1;
  world.instrumentation?.incrementCounter("amphibious.bridgeheadCampaigns");
}

function updateBridgeheadCampaigns(world: WorldState): void {
  const warAdjacency = buildWarAdjacency(world.wars);
  const player = getPlayerNation(world);
  if (world.amphibiousOperations.bridgeheadCampaigns.some((campaign) => campaign.status === "active")) {
    world.amphibiousOperations.version += 1;
  }
  for (const campaign of world.amphibiousOperations.bridgeheadCampaigns) {
    if (campaign.status !== "active") continue;
    campaign.updatedAtTick = world.time.fastTick;
    campaign.operationalRegionIds = getBridgeheadOperationalRegions(world, campaign.nationId,
      campaign.destinationPortId, campaign.campaignUnitIds);
    campaign.currentStrength = getOperationalAreaStrength(world, campaign.nationId,
      campaign.operationalRegionIds);
    campaign.supplyStatus = getBridgeheadSupplyStatus(world, campaign.destinationPortId);
    updateBridgeheadStrategicAssessment(world, campaign);
    campaign.reinforcementDeficit = Math.max(0, campaign.desiredStrength - campaign.currentStrength);

    const enemy = world.nations.find((nation) => nation.id === campaign.enemyNationId);
    if (!enemy || !isNationActive(enemy) || !isAtWar(campaign.nationId, campaign.enemyNationId, warAdjacency)) {
      finishBridgeheadCampaign(world, campaign, "completed", "target nation defeated or war ended");
      continue;
    }
    if (campaign.operationalRegionIds.length === 0 && campaign.currentStrength <= 0) {
      finishBridgeheadCampaign(world, campaign, "destroyed", "bridgehead destroyed");
      continue;
    }

    const operation = campaign.activeOperationId
      ? world.amphibiousOperations.operations.find((item) => item.id === campaign.activeOperationId)
      : undefined;
    if (operation?.phase === "landed") {
      campaign.campaignUnitIds = [...new Set([...campaign.campaignUnitIds, ...operation.assignedUnitIds])];
      campaign.completedWaves = Math.max(campaign.completedWaves, operation.waveNumber ?? campaign.currentWave);
      const previousWaveTick = campaign.lastWaveCompletedAtTick;
      campaign.lastWaveCompletedAtTick = world.time.fastTick;
      world.amphibiousOperations.bridgeheadWaveTotal += 1;
      if (previousWaveTick !== null) {
        world.amphibiousOperations.bridgeheadWaveIntervalSamples += 1;
        world.amphibiousOperations.bridgeheadWaveIntervalTicks += world.time.fastTick - previousWaveTick;
      }
      campaign.activeOperationId = null;
      campaign.activeDemandId = null;
    } else if (operation?.phase === "cancelled") {
      campaign.activeOperationId = null;
      campaign.activeDemandId = null;
    }

    const demand = campaign.activeDemandId
      ? world.amphibiousOperations.capabilityDemands.find((item) => item.id === campaign.activeDemandId)
      : undefined;
    if (demand?.operationId) {
      campaign.currentTransportCapacity = getFleetTransportCapacity(demand.assignedTransportIds.flatMap((id) => { const unit = world.units.find((item) => item.id === id); return unit ? [unit] : []; }));
      campaign.currentEscortCapacity = demand.assignedEscortIds.length;
      campaign.activeOperationId = demand.operationId;
      campaign.pendingTransportCount = demand.desiredTransportCount;
      campaign.pendingEscortCount = demand.desiredEscortCount;
      const activeOperation = world.amphibiousOperations.operations.find((item) => item.id === demand.operationId);
      campaign.waitingReason = activeOperation ? `wave ${campaign.currentWave} ${activeOperation.phase}` : "launching wave";
      continue;
    }
    if (demand && isActiveCapabilityDemand(demand)) {
      campaign.currentTransportCapacity = getFleetTransportCapacity(demand.assignedTransportIds.flatMap((id) => { const unit = world.units.find((item) => item.id === id); return unit ? [unit] : []; }));
      campaign.currentEscortCapacity = demand.assignedEscortIds.length;
      campaign.pendingTransportCount = demand.desiredTransportCount;
      campaign.pendingEscortCount = demand.desiredEscortCount;
      campaign.waitingReason = demand.waitingReason ?? "assembling reinforcement wave";
      continue;
    }
    campaign.activeDemandId = null;
    if (player?.nationId === campaign.nationId && player.commandMode !== "automatic") continue;
    campaign.currentTransportCapacity = getFleetTransportCapacity(findAvailableTransports(world, campaign.nationId, campaign.departurePortId));
    campaign.currentEscortCapacity = findAvailableEscorts(world, campaign.nationId,
      campaign.departurePortId).length;
    const candidate = reinforcementCandidate(world, campaign,
      Math.min(campaign.reinforcementDeficit, campaign.initialBridgeheadStrength));
    if (!candidate) {
      campaign.pendingTransportCount = 0;
      campaign.pendingEscortCount = 0;
      campaign.waitingReason = "waiting for a valid reinforcement route";
      continue;
    }
    campaign.currentWave += 1;
    candidate.waveNumber = campaign.currentWave;
    const created = createCapabilityDemand(world, candidate);
    campaign.activeDemandId = created.id;
    campaign.pendingTransportCount = created.desiredTransportCount;
    campaign.pendingEscortCount = created.desiredEscortCount;
    campaign.waitingReason = created.waitingReason ?? "assembling reinforcement wave";
  }
}

function reinforcementCandidate(
  world: WorldState,
  campaign: BridgeheadCampaign,
  requiredStrength: number,
): LandingCandidate | null {
  const reinforcementPorts = [campaign.destinationPortId, ...campaign.operationalRegionIds]
    .filter((id, index, all) => all.indexOf(id) === index &&
      (isEffectivelyControlledPort(world, campaign.nationId, id) ||
        isValidLandingSite(world, campaign.nationId, campaign.enemyNationId, id)));
  if (reinforcementPorts.length === 0) return null;
  const ports = (getPortTargetsByNation(world).get(campaign.nationId) ?? [])
    .filter((id) => !reinforcementPorts.includes(id) && isEffectivelyControlledPort(world, campaign.nationId, id));
  const preferredPorts = [campaign.departurePortId, ...ports.filter((id) => id !== campaign.departurePortId)];
  for (const destination of reinforcementPorts) for (const departure of preferredPorts) {
    if (departure === destination || !isEffectivelyControlledPort(world, campaign.nationId, departure)) continue;
    const route = getCachedMaritimeRoute(world, world.supplyAssessment.maritimeConnectivity, departure, destination);
    if (!route) continue;
    campaign.departurePortId = departure;
    campaign.destinationPortId = destination;
    campaign.routeRegionIds = route;
    return {
      nationId: campaign.nationId,
      enemyId: campaign.enemyNationId,
      departure,
      destination,
      route,
      score: 1_000_000 + campaign.reinforcementDeficit,
      reasons: ["bridgehead-reinforcement", "existing-overseas-objective"],
      requiredStrength: Math.max(0.5, requiredStrength),
      coastalStrength: 0,
      reserveStrength: 0,
      strategicValue: 1_000_000,
      immediateDefenderStrength: 0,
      reactionStrength: 0,
      shortReactionStrength: 0,
      mediumReactionStrength: 0,
      selectedReason: "reinforce-established-bridgehead",
      targetTypes: ["port"],
      kind: "bridgehead-reinforcement",
      bridgeheadCampaignId: campaign.id,
      waveNumber: campaign.currentWave || 1,
    };
  }
  return null;
}

function getBridgeheadOperationalRegions(
  world: WorldState,
  nationId: NationId,
  destinationPortId: MesoRegionId,
  campaignUnitIds: readonly UnitId[],
): MesoRegionId[] {
  const ownerById = getOwnerByMesoId(world);
  const mesoById = getMesoById(world);
  const neighborsById = getNeighborsById(world);
  const localIds = [destinationPortId, ...(neighborsById.get(destinationPortId) ?? [])]
    .filter((id) => mesoById.get(id)?.type !== "sea");
  const occupiedByFriendly = new Set(world.units.filter((unit) => unit.domain === "land" &&
    unit.nationId === nationId && unit.manpower > 0).map((unit) => unit.regionId));
  const trackedUnitIds = new Set(campaignUnitIds);
  const trackedUnitRegions = world.units.filter((unit) => trackedUnitIds.has(unit.id) && unit.domain === "land" &&
    unit.nationId === nationId && unit.manpower > 0).map((unit) => unit.regionId);
  const queue = [...new Set([
    ...localIds.filter((id) => ownerById.get(id) === nationId || occupiedByFriendly.has(id)),
    ...trackedUnitRegions,
  ])];
  const seen = new Set<MesoRegionId>(queue);
  for (let head = 0; head < queue.length; head += 1) {
    for (const neighborId of neighborsById.get(queue[head]!) ?? []) {
      if (seen.has(neighborId) ||
        ownerById.get(neighborId) !== nationId && !occupiedByFriendly.has(neighborId) ||
        mesoById.get(neighborId)?.type === "sea") continue;
      seen.add(neighborId);
      queue.push(neighborId);
    }
  }
  return [...seen].sort(compareIds);
}

function getOperationalAreaStrength(
  world: WorldState,
  nationId: NationId,
  regionIds: readonly MesoRegionId[],
): number {
  const operationalArea = new Set(regionIds);
  return world.units.filter((unit) => unit.domain === "land" && unit.nationId === nationId &&
    unit.manpower > 0 && operationalArea.has(unit.regionId))
    .reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0);
}

function getBridgeheadSupplyStatus(
  world: WorldState,
  destinationPortId: MesoRegionId,
): BridgeheadCampaignSupplyStatus {
  const componentId = world.supplyAssessment.componentIdByRegionId.get(destinationPortId);
  if (!componentId) return "unknown";
  return world.supplyAssessment.componentById.get(componentId)?.supplied ? "supplied" : "isolated";
}

/** Uses already-maintained ownership and local adjacencies; no campaign-local pathfinding. */
function updateBridgeheadStrategicAssessment(world: WorldState, campaign: BridgeheadCampaign): void {
  const ownerById = getOwnerByMesoId(world);
  const mesoById = getMesoById(world);
  const neighborsById = getNeighborsById(world);
  const initial = new Set(campaign.initialOperationalRegionIds);
  const current = new Set(campaign.operationalRegionIds);
  const enemyNeighborIds = new Set<MesoRegionId>();
  let enemyReactionStrength = 0;
  for (const regionId of campaign.operationalRegionIds) {
    for (const neighborId of neighborsById.get(regionId) ?? []) {
      if (ownerById.get(neighborId) === campaign.enemyNationId) enemyNeighborIds.add(neighborId);
    }
  }
  for (const unit of world.units) {
    if (unit.domain === "land" && unit.nationId === campaign.enemyNationId &&
      enemyNeighborIds.has(unit.regionId)) enemyReactionStrength += getUnitCombatStrength(unit);
  }
  let objective: MesoRegionId | null = null;
  let objectiveScore = -1;
  for (const regionId of enemyNeighborIds) {
    const building = mesoById.get(regionId)?.building;
    const score = building === "capital" ? 100 : building === "port" ? 60 : building === "city" ? 40 : 10;
    if (score > objectiveScore || score === objectiveScore && (objective === null || compareIds(regionId, objective) < 0)) {
      objective = regionId;
      objectiveScore = score;
    }
  }
  // Only districts held by occupation count; the flood fill also reaches the nation's own contiguous land.
  const captured = [...current].filter((id) => !initial.has(id) &&
    world.occupation.mesoById.get(id) === campaign.nationId && ownerById.get(id) === campaign.enemyNationId);
  campaign.regionsCaptured = captured.length;
  campaign.citiesCaptured = captured.filter((id) => mesoById.get(id)?.building === "city").length;
  campaign.portsCaptured = captured.filter((id) => mesoById.get(id)?.building === "port").length;
  campaign.operationalObjectiveId = objective;
  campaign.expansionScore = Math.min(100, enemyNeighborIds.size * 12 + objectiveScore + Math.min(30, campaign.regionsCaptured * 4));
  campaign.campaignPriority = campaign.supplyStatus === "isolated" ? 70 : Math.min(100,
    72 + Math.round(campaign.expansionScore * 0.28) + (campaign.reinforcementDeficit > 0 ? 8 : 0));
  campaign.maximumStrength = Math.max(campaign.maximumStrength, campaign.currentStrength);
  // A viable frontier raises the force objective in bounded increments, allowing
  // several useful partial waves rather than treating the first lift as the end.
  const growth = Math.min(2, campaign.completedWaves * 0.35 + campaign.expansionScore / 100);
  const reactionNeed = enemyReactionStrength * 0.6;
  campaign.desiredStrength = Math.max(campaign.desiredStrength,
    campaign.initialBridgeheadStrength * (2 + growth), reactionNeed);
}

function finishBridgeheadCampaign(
  world: WorldState,
  campaign: BridgeheadCampaign,
  status: Exclude<BridgeheadCampaignStatus, "active">,
  reason: string,
): void {
  campaign.status = status;
  campaign.completionReason = reason;
  campaign.waitingReason = reason;
  campaign.pendingTransportCount = 0;
  campaign.pendingEscortCount = 0;
  const demand = campaign.activeDemandId
    ? world.amphibiousOperations.capabilityDemands.find((item) => item.id === campaign.activeDemandId)
    : undefined;
  if (demand && isActiveCapabilityDemand(demand)) {
    releaseCapabilityAssignments(world, demand);
    demand.state = "cancelled";
    demand.waitingReason = reason;
    demand.lastValidatedAtTick = world.time.fastTick;
  }
  world.amphibiousOperations.version += 1;
  const state = world.amphibiousOperations;
  state.bridgeheadLifetimeSamples += 1;
  state.bridgeheadLifetimeTicks += Math.max(0, world.time.fastTick - campaign.createdAtTick);
  state.bridgeheadMaximumStrength = Math.max(state.bridgeheadMaximumStrength, campaign.maximumStrength);
  state.bridgeheadRegionsCaptured += campaign.regionsCaptured;
  state.bridgeheadCitiesCaptured += campaign.citiesCaptured;
  state.bridgeheadPortsCaptured += campaign.portsCaptured;
  state.bridgeheadExpansionScoreTotal += campaign.expansionScore;
  state.bridgeheadExpansionSamples += 1;
  if (status === "completed") state.bridgeheadCampaignVictories += 1;
  if (status === "destroyed") state.bridgeheadCampaignFailures += 1;
}

export function cancelBridgeheadCampaign(world: WorldState, campaignId: string): boolean {
  const campaign = world.amphibiousOperations.bridgeheadCampaigns.find((item) =>
    item.id === campaignId && item.status === "active");
  if (!campaign) return false;
  finishBridgeheadCampaign(world, campaign, "cancelled", "campaign cancelled");
  rebuildOwnership(world);
  return true;
}

function isValidReinforcementDestination(world: WorldState, operation: AmphibiousOperation): boolean {
  const campaign = world.amphibiousOperations.bridgeheadCampaigns.find((item) =>
    item.id === operation.bridgeheadCampaignId && item.status === "active");
  return !!campaign && (isEffectivelyControlledPort(world, operation.nationId, operation.destinationPortId) ||
    isValidLandingSite(world, operation.nationId, operation.enemyNationId, operation.destinationPortId)) &&
    isAtWar(operation.nationId, operation.enemyNationId, buildWarAdjacency(world.wars));
}

function assessLaunchFeasibility(
  world: WorldState,
  candidate: LandingCandidate,
  transports: readonly UnitState[],
  escorts: readonly UnitState[],
): { feasibility: AmphibiousLaunchFeasibility; diagnostic: AmphibiousLaunchFeasibilityDiagnostic } {
  const estimatedAssemblyTicks = 0;
  const estimatedTransportDelayTicks = 0;
  const estimatedEscortDelayTicks = 0;
  const estimatedEmbarkationTicks = 1;
  const convoyMoveTicks = Math.max(1,
    ...transports.map(getMoveTicksPerRegion),
    ...escorts.map(getMoveTicksPerRegion));
  const estimatedVoyageTicks = Math.max(0, candidate.route.length - 1) * Math.round(convoyMoveTicks);
  const estimatedLandingTicks = 1;
  const estimatedCompletionTicks = estimatedEmbarkationTicks +
    estimatedVoyageTicks + estimatedLandingTicks;
  const opportunity = candidate.kind === "bridgehead-reinforcement"
    ? bridgeheadOpportunityWindow()
    : estimateOpportunityWindow(world, candidate.nationId, candidate.enemyId);
  const estimatedLaunchTicks = estimatedAssemblyTicks + estimatedTransportDelayTicks + estimatedEscortDelayTicks + estimatedEmbarkationTicks;
  const requiredFeasibilityTicks = amphibiousHybridDiagnosticPolicy ? estimatedLaunchTicks : estimatedCompletionTicks;
  const safetyMarginTicks = opportunity.ticks - requiredFeasibilityTicks;
  const reason: AmphibiousLaunchRejectionReason | null = safetyMarginTicks < 0
    ? "insufficient-strategic-window" : null;
  const feasibility = {
    evaluatedAtTick: world.time.fastTick,
    estimatedAssemblyTicks, estimatedTransportDelayTicks, estimatedEscortDelayTicks,
    estimatedEmbarkationTicks, estimatedVoyageTicks, estimatedLandingTicks,
    estimatedCompletionTicks, estimatedCompletionTick: world.time.fastTick + estimatedCompletionTicks,
    estimatedOpportunityWindowTicks: opportunity.ticks, safetyMarginTicks,
    accepted: reason === null, reason, reasonFlags: opportunity.reasons,
  };
  return {
    feasibility,
    diagnostic: {
      estimatedAssemblyTicks, estimatedTransportDelayTicks, estimatedEscortDelayTicks,
      estimatedEmbarkationTicks, estimatedVoyageTicks, estimatedLandingTicks,
      estimatedLaunchTicks,
      estimatedCompletionTicks, routeSegmentCount: Math.max(0, candidate.route.length - 1), convoyMoveTicks,
      opportunityWindowTicks: opportunity.ticks, safetyMarginTicks, safetyMarginThresholdTicks: 0,
      rejectionCondition: safetyMarginTicks < 0 ? "safety-margin-negative" : "accepted",
      reason, reasonFlags: opportunity.reasons, opportunityWindow: opportunity.diagnostic,
    },
  };
}

interface OpportunityWindowEstimate {
  ticks: number;
  reasons: string[];
  diagnostic: AmphibiousLaunchFeasibilityDiagnostic["opportunityWindow"];
}

function bridgeheadOpportunityWindow(): OpportunityWindowEstimate {
  return {
    ticks: PREPARATION_TIMEOUT_TICKS, reasons: ["bridgehead-priority"],
    diagnostic: {
      source: "bridgehead-priority", surrenderThreshold: null, enemySurrenderScore: null, resistance: null,
      resistanceWindowTicks: null, warAgeTicks: null, ageWindowTicks: null, afterAgeCapTicks: null,
      strategicProgressScore: null, strategicProgressMultiplier: null, afterStrategicProgressTicks: null,
      activeLandOffensiveCount: null, activeLandOffensiveMultiplier: null, afterActiveLandOffensiveTicks: null,
      enemyCapitalThreat: null, afterEnemyCapitalCapTicks: null, ownCapitalThreat: null,
      afterOwnCapitalCapTicks: null, finalWindowTicks: PREPARATION_TIMEOUT_TICKS,
    },
  };
}

function positioningTicks(unit: UnitState, segments: number | null): number {
  if (segments === null) return PREPARATION_TIMEOUT_TICKS + 1;
  const perSegment = getMoveTicksPerRegion(unit);
  const progressTicks = Math.floor(Math.max(0, unit.moveProgressMs) / FAST_TICK_MS);
  return Math.max(0, segments * perSegment - progressTicks);
}

function estimateOpportunityWindow(
  world: WorldState,
  nationId: NationId,
  enemyId: NationId,
): OpportunityWindowEstimate {
  const reasons: string[] = [];
  const war = findWar(world.wars, nationId, enemyId);
  const warAge = war ? Math.max(0, world.time.fastTick - war.startedAtFastTick) : 0;
  const enemy = world.nations.find((nation) => nation.id === enemyId);
  const threshold = Math.max(0.001, WORLD_BALANCE.war.surrender.threshold);
  const resistance = clamp(1 - (enemy?.surrenderScore ?? 0) / threshold, 0, 1);
  const resistanceWindowTicks = Math.round(120 + resistance * 1080);
  let window = resistanceWindowTicks;
  reasons.push(`enemy-resistance:${resistance.toFixed(2)}`);
  // Without a land front, elapsed time alone cannot close the only invasion route.
  const ageWindow = hasAmphibiousLandFront(world, nationId, enemyId)
    ? Math.max(240, Math.round(1200 - Math.max(0, warAge - 800) * 0.25))
    : 1200;
  if (ageWindow < window) reasons.push("mature-war");
  window = Math.min(window, ageWindow);
  const afterAgeCapTicks = window;

  const progress = getStrategicProgressAssessment(world, nationId, enemyId);
  let strategicProgressMultiplier: number | null = null;
  if (progress && progress.score > 0) {
    strategicProgressMultiplier = 1 - Math.min(0.35, progress.score / 100 * 0.35);
    window = Math.round(window * strategicProgressMultiplier);
    reasons.push("existing-strategic-progress");
  }
  const afterStrategicProgressTicks = window;
  const activeOffensives = world.offensiveOperations.operations.filter((operation) =>
    operation.nationId === nationId && operation.enemyNationId === enemyId && operation.outcome === null).length;
  const activeLandOffensiveMultiplier = activeOffensives > 0 ? Math.max(0.65, 1 - activeOffensives * 0.1) : null;
  if (activeLandOffensiveMultiplier !== null) {
    window = Math.round(window * activeLandOffensiveMultiplier);
    reasons.push("active-land-offensive");
  }
  const afterActiveLandOffensiveTicks = window;
  const enemyCapital = getCapitalDefenseAssessment(world, enemyId)?.threatLevel;
  if (enemyCapital === "critical") { window = Math.min(window, 180); reasons.push("enemy-capital-critical"); }
  else if (enemyCapital === "threatened") {
    if (amphibiousStrategicWindowDiagnosticPolicy === "relaxed-540") {
      window = Math.min(window, 540); reasons.push("enemy-capital-threatened:relaxed-540");
    } else if (amphibiousStrategicWindowDiagnosticPolicy === "soft-0.75") {
      window = Math.round(window * 0.75); reasons.push("enemy-capital-threatened:soft-0.75");
    } else {
      window = Math.min(window, 360); reasons.push("enemy-capital-threatened");
    }
  }
  const afterEnemyCapitalCapTicks = window;
  const ownCapital = getCapitalDefenseAssessment(world, nationId)?.threatLevel;
  if (ownCapital === "critical") { window = Math.min(window, 120); reasons.push("own-capital-critical"); }
  else if (ownCapital === "threatened") { window = Math.min(window, 300); reasons.push("own-capital-threatened"); }
  const afterOwnCapitalCapTicks = window;
  const finalWindowTicks = Math.max(0, window);
  return {
    ticks: finalWindowTicks, reasons,
    diagnostic: {
      source: "strategic", surrenderThreshold: threshold, enemySurrenderScore: enemy?.surrenderScore ?? null,
      resistance, resistanceWindowTicks, warAgeTicks: warAge, ageWindowTicks: ageWindow, afterAgeCapTicks,
      strategicProgressScore: progress?.score ?? null, strategicProgressMultiplier, afterStrategicProgressTicks,
      activeLandOffensiveCount: activeOffensives, activeLandOffensiveMultiplier, afterActiveLandOffensiveTicks,
      enemyCapitalThreat: enemyCapital ?? null, afterEnemyCapitalCapTicks,
      ownCapitalThreat: ownCapital ?? null, afterOwnCapitalCapTicks, finalWindowTicks,
    },
  };
}

function recordFeasibilitySample(world: WorldState, feasibility: AmphibiousLaunchFeasibility): void {
  const state = world.amphibiousOperations;
  state.feasibilitySampleCount += 1;
  state.totalEstimatedCompletionTicks += feasibility.estimatedCompletionTicks;
  state.totalOpportunityWindowTicks += feasibility.estimatedOpportunityWindowTicks;
  state.totalSafetyMarginTicks += feasibility.safetyMarginTicks;
}

function evaluateRejectedOutcomes(world: WorldState): void {
  const warAdjacency = buildWarAdjacency(world.wars);
  for (const rejection of world.amphibiousOperations.launchRejections) {
    if (rejection.falsePositiveEvaluated || world.time.fastTick < rejection.estimatedCompletionTick) continue;
    rejection.falsePositiveEvaluated = true;
    if (isAtWar(rejection.nationId, rejection.enemyNationId, warAdjacency) &&
      isValidLandingSite(world, rejection.nationId, rejection.enemyNationId, rejection.destinationPortId) &&
      isStrategicOpportunity(world, rejection.nationId, rejection.enemyNationId)) {
      world.amphibiousOperations.falsePositiveCount += 1;
    }
  }
}

function reconcileOperations(world: WorldState): void {
  rebuildOwnership(world);
  for (const demand of world.amphibiousOperations.capabilityDemands) {
    if (!demand.operationId || demand.state !== "ready") continue;
    const operation = world.amphibiousOperations.operations.find((item) => item.id === demand.operationId);
    if (operation?.phase !== "cancelled") continue;
    demand.state = "cancelled";
    demand.lastValidatedAtTick = world.time.fastTick;
    world.amphibiousOperations.capabilityDemandsCancelled += 1;
    world.amphibiousOperations.version += 1;
  }
}

function isActiveCapabilityDemand(demand: AmphibiousCapabilityDemand): boolean {
  return demand.operationId === null &&
    (demand.state === "waiting-transport" || demand.state === "waiting-escort" ||
      demand.state === "waiting-landing-force" || demand.state === "assembling" || demand.state === "ready");
}

function findAvailableTransports(
  world: WorldState,
  nationId: NationId,
  departurePortId?: MesoRegionId,
): UnitState[] {
  const logisticsTransportIds = new Set(
    world.supplyAssessment.maritimeLogistics.assignments.map((assignment) => assignment.transportId),
  );
  const fleet = world.units.filter((unit) =>
    isOperationalTransport(unit, nationId) &&
    Number.isFinite(unit.moveTicksPerRegion) &&
    !logisticsTransportIds.has(unit.id) &&
    !isAmphibiousOwnedUnit(world, unit.id)
  );
  return rankReachableFleet(world, fleet, departurePortId);
}

function findAvailableEscorts(
  world: WorldState,
  nationId: NationId,
  departurePortId?: MesoRegionId,
): UnitState[] {
  const reserveIds = new Set(world.supplyAssessment.navalStrategy.missions
    .filter((mission) => mission.nationId === nationId && mission.type === "RESERVE")
    .flatMap((mission) => mission.shipIds));
  const fleet = world.units.filter((unit) =>
    isOperationalCombatShip(unit, nationId) &&
    Number.isFinite(unit.moveTicksPerRegion) &&
    reserveIds.has(unit.id) &&
    !isAmphibiousOwnedUnit(world, unit.id)
  );
  return rankReachableFleet(world, fleet, departurePortId);
}

function rankReachableFleet(
  world: WorldState,
  fleet: UnitState[],
  departurePortId?: MesoRegionId,
): UnitState[] {
  if (!departurePortId) return fleet.sort(compareUnits);
  return fleet.flatMap((unit) => {
    const segments = getCachedMaritimePositioningSegments(world, unit.regionId, departurePortId);
    return segments === null ? [] : [{ unit, eta: positioningTicks(unit, segments) }];
  }).sort((a, b) => a.eta - b.eta || compareUnits(a.unit, b.unit)).map(({ unit }) => unit);
}

function selectLandingForce(
  world: WorldState,
  demand: AmphibiousCapabilityDemand,
  leasedCapacity: number,
): { units: UnitState[]; strength: number } {
  const { nationId, departurePortId, requiredLandingStrength } = demand;
  const previousIds = new Set(demand.assignedLandingUnitIds);
  const distance = getControlledDistanceField(world, nationId, [departurePortId]).distanceByRegionId;
  const assemblyTicks = (unit: UnitState) => (distance.get(unit.regionId) ?? Infinity) * getMoveTicksPerRegion(unit);
  const unavailable = new Set([
    ...world.retreatPlans.retreatIdByUnitId.keys(),
    ...world.reorganization.planIdByUnitId.keys(),
    ...world.strategicReserves.reserveNationByUnitId.keys(),
    ...world.collapseAdvances.advanceNationByUnitId.keys(),
    ...world.offensiveOperations.operations.filter((operation) => operation.outcome === null)
      .flatMap((operation) => operation.assignedUnitIds),
  ]);
  const player = getPlayerNation(world);
  const candidates = world.units.filter((unit) =>
    unit.domain === "land" && unit.nationId === nationId &&
    !(player?.nationId === nationId && player.landOrders.has(unit.id)) &&
    getUnitCombatStrength(unit) > 0 && !unavailable.has(unit.id) &&
    !world.amphibiousOperations.operationByUnitId.has(unit.id) &&
    (!world.amphibiousOperations.capabilityDemandByUnitId.has(unit.id) || previousIds.has(unit.id)) &&
    canReachControlled(world, nationId, unit.regionId, departurePortId)
  ).sort((a, b) =>
    Number(previousIds.has(b.id)) - Number(previousIds.has(a.id)) ||
    assemblyTicks(a) - assemblyTicks(b) ||
    compareLandingUnits(a, b));
  if (demand.playerPlan) {
    const units = candidates.slice(0, demand.playerPlan.unitCount);
    return { units, strength: units.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0) };
  }
  const expeditionCandidates = getExpeditionCandidates(world, nationId, candidates);
  const preferred = assembleLandingForce(expeditionCandidates, requiredLandingStrength);
  const capacity = leasedCapacity || getFleetTransportCapacity(
    findAvailableTransports(world, nationId, departurePortId));
  if (capacity <= 0 || preferred.units.length <= capacity) return preferred;

  // Concentrate stronger units when doing so makes the assault fit the fleet.
  const concentrated = assembleLandingForce(
    expeditionCandidates.sort(compareLandingUnits).slice(0, capacity), requiredLandingStrength);
  return concentrated.strength >= requiredLandingStrength ? concentrated : preferred;
}

function assembleLandingForce(candidates: UnitState[], requiredLandingStrength: number):
  { units: UnitState[]; strength: number } {
  const units: UnitState[] = [];
  let strength = 0;
  for (const unit of candidates) {
    if (strength >= requiredLandingStrength) break;
    units.push(unit);
    strength += getUnitCombatStrength(unit);
  }
  return { units, strength };
}

function deriveForceRequirement(
  world: WorldState,
  nationId: NationId,
  departurePortId: MesoRegionId,
  requiredStrength: number,
  requestedUnitCount?: number,
): { landUnitCount: number; transportCount: number; escortCount: number } {
  const distance = getControlledDistanceField(world, nationId, [departurePortId]).distanceByRegionId;
  const unavailable = new Set([
    ...world.retreatPlans.retreatIdByUnitId.keys(),
    ...world.reorganization.planIdByUnitId.keys(),
    ...world.strategicReserves.reserveNationByUnitId.keys(),
    ...world.collapseAdvances.advanceNationByUnitId.keys(),
    ...world.offensiveOperations.operations.filter((operation) => operation.outcome === null)
      .flatMap((operation) => operation.assignedUnitIds),
  ]);
  const eligible = world.units.filter((unit) =>
    unit.domain === "land" && unit.nationId === nationId && !unavailable.has(unit.id) &&
    canReachControlled(world, nationId, unit.regionId, departurePortId) &&
    Number.isFinite(distance.get(unit.regionId))).sort(compareLandingUnits);
  const averageStrength = eligible.length > 0
    ? eligible.reduce((sum, unit) => sum + getUnitCombatStrength(unit), 0) / eligible.length
    : WORLD_BALANCE.unit.types.Infantry.manpower *
      WORLD_BALANCE.unit.types.Infantry.combatPower * 0.75;
  let assembledStrength = 0;
  let landUnitCount = 0;
  for (const unit of eligible) {
    if (assembledStrength >= requiredStrength) break;
    assembledStrength += getUnitCombatStrength(unit);
    landUnitCount += 1;
  }
  if (assembledStrength < requiredStrength) {
    landUnitCount += Math.ceil((requiredStrength - assembledStrength) / Math.max(0.5, averageStrength));
  }
  landUnitCount = requestedUnitCount ?? Math.max(1, landUnitCount);
  const transportCapacity = getDesignTransportCapacity(getNationalDesign(world, nationId, "TransportShip"));
  const transportCount = Math.max(1, Math.ceil(landUnitCount / transportCapacity));
  const escortCount = Math.max(1, Math.ceil(transportCount /
    Math.max(1, WORLD_BALANCE.unit.amphibiousAssault.escortsPerTransports)));
  return { landUnitCount, transportCount, escortCount };
}

export interface AmphibiousNavalProductionDemand {
  nationId: NationId;
  departurePortId: MesoRegionId;
  priority: number;
  transports: number;
  escorts: number;
}

/** Lightweight slow-tick adapter consumed by the unified naval production loop. */
export function getAmphibiousNavalProductionDemands(
  world: WorldState,
): AmphibiousNavalProductionDemand[] {
  refreshFleetReadinessTargets(world);
  const demands: AmphibiousNavalProductionDemand[] = [];
  for (const target of world.amphibiousOperations.fleetReadinessTargets) {
    const transports = countReachableFleet(world, target.nationId, target.departurePortId, "TransportShip");
    const escorts = countReachableFleet(world, target.nationId, target.departurePortId, "CombatShip");
    demands.push({
      nationId: target.nationId,
      departurePortId: target.departurePortId,
      priority: target.desiredTransportCount + target.desiredEscortCount,
      transports: Math.max(0, target.desiredTransportCount - transports),
      escorts: Math.max(0, target.desiredEscortCount - escorts),
    });
  }
  return demands;
}

function refreshFleetReadinessTargets(world: WorldState): void {
  const warAdjacency = buildWarAdjacency(world.wars);
  const retention = Math.max(0, WORLD_BALANCE.unit.amphibiousAssault.fleetReadinessRetentionTicks);
  world.amphibiousOperations.fleetReadinessTargets = world.amphibiousOperations.fleetReadinessTargets
    .filter((target) => {
      const nation = world.nations.find((item) => item.id === target.nationId);
      return !!nation && isNationActive(nation) &&
      isAtWar(target.nationId, target.enemyNationId, warAdjacency) &&
      isEffectivelyControlledPort(world, target.nationId, target.departurePortId) &&
      world.time.fastTick - target.lastOpportunityAtTick <= retention;
    });
}

function countReachableFleet(
  world: WorldState,
  nationId: NationId,
  departurePortId: MesoRegionId,
  type: "TransportShip" | "CombatShip",
): number {
  return world.units.filter((unit) => unit.nationId === nationId && unit.type === type &&
    Number.isFinite(unit.moveTicksPerRegion) &&
    (type === "TransportShip" ? isOperationalTransport(unit, nationId) : isOperationalCombatShip(unit, nationId)) &&
    getCachedMaritimePositioningSegments(world, unit.regionId, departurePortId) !== null).length;
}

function findAvailableEscort(world: WorldState, nationId: NationId): UnitState | undefined {
  return findAvailableEscorts(world, nationId)[0];
}
function rebuildOwnership(world: WorldState): void {
  const map = new Map<UnitId, AmphibiousOperation>();
  for (const op of world.amphibiousOperations.operations) if (op.phase !== "landed" && op.phase !== "cancelled")
    for (const id of [...op.assignedUnitIds, ...op.transportIds, ...op.escortIds]) map.set(id, op);
  world.amphibiousOperations.operationByUnitId = map;
  const capabilityMap = new Map<UnitId, AmphibiousCapabilityDemand>();
  for (const demand of world.amphibiousOperations.capabilityDemands) {
    if (!isActiveCapabilityDemand(demand)) continue;
    // Only committed landing units are assigned; naval ownership requires a complete fleet lease.
    const navalIds = hasCompleteFleetLease(demand)
      ? [...demand.assignedTransportIds, ...demand.assignedEscortIds] : [];
    for (const id of [...navalIds, ...demand.assignedLandingUnitIds]) {
      capabilityMap.set(id, demand);
    }
  }
  world.amphibiousOperations.capabilityDemandByUnitId = capabilityMap;
}
function releaseCapabilityAssignments(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const unitById = getUnitIndex(world);
  for (const id of [...demand.assignedTransportIds, ...demand.assignedEscortIds, ...demand.assignedLandingUnitIds]) {
    const unit = unitById.get(id);
    if (unit) resetMovement(unit);
  }
  demand.assignedTransportIds = [];
  demand.assignedEscortIds = [];
  demand.assignedLandingUnitIds = [];
  demand.fleetLeaseStartedAtTick = null;
}
function releaseFleetLease(world: WorldState, demand: AmphibiousCapabilityDemand): void {
  const unitById = getUnitIndex(world);
  for (const id of [...demand.assignedTransportIds, ...demand.assignedEscortIds]) {
    const unit = unitById.get(id);
    if (unit) resetMovement(unit);
  }
  demand.assignedTransportIds = [];
  demand.assignedEscortIds = [];
  demand.fleetLeaseStartedAtTick = null;
  demand.fleetReachableAtTick = null;
  demand.assemblyStartedAtTick = null;
  demand.assemblyCompletedAtTick = null;
  demand.assemblyEtaTicks = 0;
  demand.initialAssemblyEtaTicks = 0;
  demand.readyAtTick = null;
}
/** True when a district is an enemy port, or an enemy coast where troops can wade ashore. */
function isValidLandingSite(world: WorldState, nationId: NationId, enemyId: NationId, id: MesoRegionId): boolean {
  const region = getMesoById(world).get(id);
  return !!region && region.type !== "sea" && (region.building === "port" || isCoastal(world, id)) &&
    getOwnerByMesoId(world).get(id) === enemyId && isAtWar(nationId, enemyId, buildWarAdjacency(world.wars));
}
/** True when a land district touches the sea. */
function isCoastal(world: WorldState, id: MesoRegionId): boolean {
  const mesoById = getMesoById(world);
  return (getNeighborsById(world).get(id) ?? []).some((neighbor) => mesoById.get(neighbor)?.type === "sea");
}
/** Most beaches beside the enemy's ports that a landing plan weighs. */
const MAX_BEACH_SITES = 6;
/**
 * Enemy ports followed by the open beaches nearest its cities, where a landing may go ashore without a harbour.
 *
 * @param world World to read.
 * @param enemyId Nation whose coast is searched.
 * @param ports The enemy's ports.
 */
function getLandingSites(world: WorldState, enemyId: NationId, ports: readonly MesoRegionId[]): MesoRegionId[] {
  const owners = getOwnerByMesoId(world);
  const mesoById = getMesoById(world);
  const neighbors = getNeighborsById(world);
  const beaches: { id: MesoRegionId; urban: number }[] = [];
  for (const region of world.mesoRegions) {
    if (region.type === "sea" || region.building === "port" || owners.get(region.id) !== enemyId || !isCoastal(world, region.id)) continue;
    const near = [region.id, ...(neighbors.get(region.id) ?? [])].map((id) => mesoById.get(id)?.building);
    const urban = Number(near.includes("capital")) * 2 + Number(near.includes("city"));
    beaches.push({ id: region.id, urban });
  }
  beaches.sort((a, b) => b.urban - a.urban || compareIds(a.id, b.id));
  return [...ports, ...beaches.slice(0, MAX_BEACH_SITES).map((beach) => beach.id)];
}
function isStoredRouteValid(world: WorldState, route: readonly MesoRegionId[], departure: MesoRegionId, destination: MesoRegionId): boolean {
  if (route.length < 2 || route[0] !== departure || route.at(-1) !== destination) return false;
  const neighbors = getNeighborsById(world);
  return route.slice(1).every((regionId, index) =>
    (neighbors.get(route[index]!) ?? []).includes(regionId));
}
function routesEqual(a: readonly MesoRegionId[], b: readonly MesoRegionId[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
function positionShipAtPort(world: WorldState, ship: UnitState, port: MesoRegionId): void {
  moveNavalUnitToward(world, ship, port, FAST_TICK_MS);
}
function resetMovement(unit: UnitState): void { unit.moveTargetId = null; unit.moveFromId = null; unit.moveToId = null; unit.moveProgressMs = 0; }
function compareIds(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
function compareUnits(a: UnitState, b: UnitState): number { return compareIds(a.id, b.id); }
function compareLandingUnits(a: UnitState, b: UnitState): number {
  return getUnitCombatStrength(b) - getUnitCombatStrength(a) || compareUnits(a, b);
}
function estimateAverageRegionSpan(world: WorldState): number {
  if (world.cache.averageRegionSpanMapVersion === world.mapVersion) {
    return world.cache.averageRegionSpan;
  }
  const mesoById = getMesoById(world);
  let total = 0;
  let samples = 0;
  for (const region of world.mesoRegions) {
    for (const neighbor of region.neighbors) {
      if (region.id >= neighbor.id) continue;
      const center = mesoById.get(neighbor.id)?.center;
      if (!center) continue;
      total += Math.hypot(region.center.x - center.x, region.center.y - center.y);
      samples += 1;
    }
  }
  world.cache.averageRegionSpan = samples > 0
    ? Math.max(1, total / samples)
    : Math.max(1, Math.min(world.width, world.height) / 10);
  world.cache.averageRegionSpanMapVersion = world.mapVersion;
  return world.cache.averageRegionSpan;
}
function selectLandingReason(factors: { capitalCoast: boolean; strategicCity: boolean;
  supplySource: boolean; weakDefense: boolean; nearbyFriendlyObjective: boolean;
  expansionRegions: number; reactionStrength: number }): string {
  if (factors.weakDefense && factors.reactionStrength === 0) return "isolated weak defense";
  if (factors.supplySource) return "maritime supply source";
  if (factors.nearbyFriendlyObjective) return "supports friendly objective";
  if (factors.expansionRegions > 1) return "inland expansion potential";
  if (factors.capitalCoast) return "capital access worth the risk";
  if (factors.strategicCity) return "strategic city access";
  return "best value-to-reaction balance";
}
function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, value)); }
