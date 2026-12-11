import { updateCalledWarEndings } from "./called-wars";
import { updateSealiftPrograms } from "./sealift-program";
import { updateEnclaveAbsorption } from "./enclave-absorption";
import { updateWarCampaigns } from "./war-campaign/update";
import { updatePlayerNavalOrders } from "./player-naval-orders";
import { updateResourceReparations } from "./resource-reparations";
import { updateCrisisDeployments } from "./crisis-deployment";
import { updateForcedDisplacement } from "./forced-displacement";
import { updateReligiousPersecution } from "./religious-persecution";
import { updateReligions } from "./religions";
import { updateGreatPeople } from "./great-people";
import { updateCultures } from "./cultures";
import { updatePeaceConferences } from "./peace-conference";
import { updateFoodTrade } from "./food-trade";
import { updateFoodSupply } from "./food-supply";
import { updateGreatWorks } from "./great-works";
import { updateRulers } from "./rulers";
import { updateProphecies } from "./prophecies";
import { updateArmsRaces } from "./arms-race";
import { updateBorderWalls } from "./border-walls";
import { updateRivalries } from "./rivalries";
import { updateClimate } from "./climate";
import { updatePilgrimages } from "./pilgrimages";
import { updateResistancePledges } from "./resistance-pledges";
import { updatePartisans } from "./partisans";
import { updateMutinies } from "./mutinies";
import { updateScorchedEarth } from "./scorched-earth";
import { updateHarbors } from "./harbors";
import { updatePhoenixCities } from "./phoenix-cities";
import { updateGrandGames } from "./grand-games";
import { updateWarLoans } from "./war-loans";
import { updateSpringFloods } from "./spring-floods";
import { updateTsunamis } from "./tsunamis";
import { updateWildfires } from "./wildfires";
import { updateBrainDrain } from "./brain-drain";
import { updateBorderAmbition } from "./border-ambition";
import { updatePeakTerritory } from "./peak-territory";
import { updateFreeCities } from "./free-cities";
import { updateCapitalMoves } from "./capital-moves";
import { updateBreadRiots } from "./bread-riots";
import { updatePeaceDividends } from "./peace-dividends";
import { updateGreatFires } from "./great-fires";
import { updateAutumnStorms, updateWinterAttrition } from "./winter-attrition";
import { updateWarAftermath } from "./war-aftermath";
import { updateContagion, updateWarTyphus } from "./contagion";
import { updateHungerRaids } from "./hunger-raids";
import { updateFamousBattles } from "./famous-battles";
import { updatePeaceAnniversaries } from "./peace-anniversaries";
import { updateAmnesties } from "./amnesties";
import { updateRuinTreasures } from "./ruin-treasures";
import { updateHarvestFestivals } from "./harvest-festivals";
import { updateRelicReturns } from "./relics";
import { updateMetropolises } from "./metropolises";
import { updateRebuiltCities } from "./rebuilt-cities";
import { updateStatues } from "./folk-heroes";
import { updateSisterCities } from "./sister-cities";
import { updateLocalOmens } from "./local-omens";
import { updateTownCharters } from "./town-charters";
import { updateRoyalRoads } from "./royal-roads";
import { updateLighthouses } from "./lighthouses";
import { updateMonasteries } from "./monasteries";
import { updateShipwrecks } from "./shipwrecks";
import { updateBorderMarkets } from "./border-markets";
import { updateEarthquakes } from "./earthquakes";
import { updateLocustSwarms } from "./locust-swarms";
import { updateStoneBridges } from "./stone-bridges";
import { updateDefectingDistricts } from "./defecting-districts";
import { updatePirateBands } from "./pirate-bands";
import { updateBorderForts } from "./border-forts";
import { updateSolarEclipses } from "./solar-eclipses";
import { updateWorldOmens } from "./world-omens";
import { updateBudgetPolicies } from "./budget-policy";
import { updatePublicWorks } from "./public-works";
import { updateMilitaryFunding } from "./military-funding";
import { updateTreasuries } from "./treasury";
import { updateSubjectRedistribution } from "./subject-redistribution";
import { updateSubjectAutonomy } from "./subject-autonomy";
import { updateAnnexations } from "./annexation";
import { updateNationalistMovements } from "./nationalist-movements";
import { updateBorderIncidents } from "./border-incidents";
import { updateFactionSanctions } from "./trade-embargo";
import { updateDefensePacts } from "./defense-pacts";
import { updateTerritorialGovernance } from "./territorial-governance";
import { updatePopulationMigration } from "./population-migration";
import { updateCoastalInvestment } from "./coastal-investment";
import { updateSubjectGovernments } from "./subject-governments";
import { updateForeignPoliticalInfluence } from "./political-influence";
import { updateNationalPolitics } from "./politics";
import { updateExileGovernments } from "./exile-government";
import { updateVolunteers } from "./volunteers";
import { updateAlliedWarRequests } from "./allied-war-requests";
import { updateMilitaryAccess } from "./military-access";
import { updateMobilization, updateDemobilization } from "./mobilization";
import { updateTerritorialDeals } from "./territorial-deals";
import { updateTerritorialClaims } from "./territorial-claims";
import { updateFactions, updateFactionWarCalls } from "./factions";
import { updateWarMediation } from "./war-mediation";
import { updateWorldCongress } from "./world-congress";
import { updateWorldGames } from "./world-games";
import { updateEnvoyIncidents } from "./envoy-incidents";
import { updateSecretPacts } from "./secret-pacts";
import { updateTribute } from "./tribute";
import { updateHolyOrders } from "./holy-orders";
import { updateTradeLeagues } from "./trade-leagues";
import { updateNationalUnification } from "./national-unification";
import { updateCoalitions } from "./coalitions";
import { updateGovernorates } from "./governorates";
import { updateFrontierWorld } from "./frontier-update";
import { updateFederations } from "./federations";
import { updateCommerce } from "./commerce";
import { updateTechnologyExchange } from "./technology-exchange";
import { updateTechTheft } from "./tech-theft";
import { updateArmsAid } from "./arms-aid";
import { updateInternationalTrade } from "./international-trade";
import { updateEquipmentRefits } from "./equipment-development";
import { updateResearch } from "./research";
import { updateDiplomaticPeace } from "./diplomatic-peace";
import { updatePlayerFronts } from "./player-fronts";
import { updateDiplomaticCrises } from "./diplomatic-crises";
import { updateDiplomaticRelations } from "./diplomacy";
import { WORLD_BALANCE } from "../data/balance";
import type { WorldState } from "./world-state";
import { updateBattles } from "./battles";
import { updateCapitals } from "./capitals";
import { updateCivilWar } from "./civil-war";
import {
  updateAmphibiousCapabilityAssembly,
  updateAmphibiousOperations,
  updateAmphibiousPlanning,
} from "./amphibious";
import { repositionUnits } from "./nation/reposition-units";
import { updateOccupation } from "./occupation";
import { updateProduction } from "./production";
import { updateSurrender } from "./surrender";
import { updateWarCooperation } from "./war-cooperation";
import { updateWarDeclarations } from "./war-declaration";
import { updateLandFronts } from "./land-fronts";
import { updateNationFrontPlans } from "./nation-front-plans";
import { updateNationFrontAllocations } from "./nation-front-allocations";
import {
  cancelOffensiveOperationsForCapitalEmergency,
  updateOffensiveOperations,
} from "./offensive-operations";
import { advanceDefeatedWithdrawals, recoverDefeatedFormations, repatriatePrisoners } from "./defeated-formations";
import { updatePrisonerExchanges } from "./prisoner-exchange";
import { updateIndustrialRecovery } from "./industrial-recovery";
import { updateRetreatPlans } from "./retreat-plans";
import { updateCapitalDefense } from "./capital-defense";
import { updateStrategicReserves } from "./strategic-reserves";
import { updateReorganization } from "./reorganization";
import { updateFrontlineCoverage } from "./frontline-coverage";
import { updateStalematePressure } from "./stalemate-pressure";
import { updateStrategicProgress } from "./strategic-progress";
import { updateStrategicThreatObservation } from "./strategic-threat-observation";
import { updateCommonThreatCoalitions } from "./common-threat-coalitions";
import { updateCollapseAdvances } from "./collapse-advance";
import { updateBattlefieldTopology } from "./battlefield-topology";
import { updateSupplyAssessment } from "./supply-assessment";
import { updateIsolationEffects } from "./isolation-effects";
import { updateMaritimeEscortMovement } from "./maritime-escort";
import { updateConvoyMovement } from "./convoy-system";
import {
  recordMaritimeInterdictionCombat,
  updateMaritimeInterdictionMovement,
} from "./maritime-interdiction";
import { updateNavalStrategyMovement } from "./naval-strategy";
import { updateSupplyCutoffAnalysis } from "./supply-cutoff";
import { updateSupplyDefense } from "./supply-defense";
import { updateSupplyRelief } from "./supply-relief";
import {
  beginAiGeographyEvaluation,
  prepareFrontDistanceFields,
} from "./ai-geography";
import {
  FAST_TICK_MS,
  SLOW_TICK_MS,
  completedSlowTicks,
  getSpeedMultiplier,
  type SimClock,
} from "./time";

const MAX_FRAME_MS = 250;
const MAX_FAST_TICKS_PER_FRAME = 8;
/** Per-frame simulation budget at normal speeds, leaving room for 60 fps rendering. */
const FAST_TICK_BUDGET_MS = 8;
/** Per-frame budget once the viewer asks for fast-forward; frame rate matters less than speed. */
const FAST_FORWARD_TICK_BUDGET_MS = 16;
const FAST_FORWARD_SPEED_MULTIPLIER = 8;

export function updateSimulation(world: WorldState, clock: SimClock, deltaMs: number): void {
  if (clock.paused || !Number.isFinite(deltaMs)) return;
  const clampedDelta = Math.min(MAX_FRAME_MS, Math.max(0, deltaMs));
  const speedMultiplier = getSpeedMultiplier(clock);
  const scaledMs = clampedDelta * speedMultiplier;
  if (scaledMs <= 0) {
    return;
  }

  clock.accumulatorMs += scaledMs;

  const budgetMs =
    speedMultiplier >= FAST_FORWARD_SPEED_MULTIPLIER
      ? FAST_FORWARD_TICK_BUDGET_MS
      : FAST_TICK_BUDGET_MS;
  let processedFastTicks = 0;
  const fastTickBudgetStartedAt =
    clock.accumulatorMs >= FAST_TICK_MS || isSlowTickPending(world)
      ? performance.now()
      : 0;
  while (processedFastTicks < MAX_FAST_TICKS_PER_FRAME) {
    if (isSlowTickPending(world)) {
      // Slow ticks are the expensive spikes; they are budgeted as separate steps.
      stepSlowTick(world, SLOW_TICK_MS);
    } else if (clock.accumulatorMs >= FAST_TICK_MS) {
      clock.accumulatorMs -= FAST_TICK_MS;
      stepFastTick(world, FAST_TICK_MS);
      processedFastTicks += 1;
    } else {
      break;
    }
    if (performance.now() - fastTickBudgetStartedAt >= budgetMs) {
      break;
    }
  }
}

function isSlowTickPending(world: WorldState): boolean {
  return world.time.slowTick < completedSlowTicks(world.time.fastTick);
}

export function stepSimulationDay(world: WorldState): void {
  stepFastTick(world, FAST_TICK_MS);
  const dueSlowTicks = completedSlowTicks(world.time.fastTick);
  while (world.time.slowTick < dueSlowTicks) {
    stepSlowTick(world, SLOW_TICK_MS);
  }
}

export function stepFastTick(world: WorldState, dtMs: number): void {
  const instrumentation = world.instrumentation;
  const occupationVersionBefore = instrumentation
    ? world.occupation.version
    : 0;
  const territoryVersionBefore = instrumentation ? world.territoryVersion : 0;
  world.time.fastTick += 1;
  world.time.elapsedMs += dtMs;

  let startedAt = instrumentation ? performance.now() : 0;
  repositionUnits(world, dtMs);
  if (instrumentation) {
    instrumentation.recordDuration("repositionUnits", performance.now() - startedAt);
  }
  if (Boolean(WORLD_BALANCE.unit.naval?.amphibiousEnabled)) {
    updateAmphibiousCapabilityAssembly(world, dtMs);
    updateAmphibiousOperations(world);
  }
  updateMaritimeEscortMovement(world, dtMs);
  updateConvoyMovement(world, dtMs);
  updateMaritimeInterdictionMovement(world, dtMs);
  updateNavalStrategyMovement(world, dtMs);
  updatePlayerNavalOrders(world, dtMs);
  recordMaritimeInterdictionCombat(world);
  startedAt = instrumentation ? performance.now() : 0;
  updateBattles(world);
  recordMaritimeInterdictionCombat(world);
  if (instrumentation) {
    instrumentation.recordDuration("battle.update", performance.now() - startedAt);
  }

  startedAt = instrumentation ? performance.now() : 0;
  updateOccupation(world);
  advanceDefeatedWithdrawals(world);
  if (instrumentation) {
    instrumentation.recordDuration("updateOccupation", performance.now() - startedAt);
    instrumentation.incrementCounter("occupation.fullRegionScans");
    instrumentation.incrementCounter(
      "occupation.regionsScanned",
      world.mesoRegions.length,
    );
  }

  startedAt = instrumentation ? performance.now() : 0;
  updateCapitals(world);
  if (instrumentation) {
    instrumentation.recordDuration("updateCapitals", performance.now() - startedAt);
  }
  updateWarCooperation(world);
  updateCivilWar(world);

  startedAt = instrumentation ? performance.now() : 0;
  updateSurrender(world);
  if (instrumentation) {
    instrumentation.recordDuration("surrender", performance.now() - startedAt);
    instrumentation.incrementCounter(
      "world.occupationChanges",
      world.occupation.version - occupationVersionBefore,
    );
    instrumentation.incrementCounter(
      "world.territoryChanges",
      world.territoryVersion - territoryVersionBefore,
    );
  }
}

export function stepSlowTick(world: WorldState, _dtMs: number): void {
  world.time.slowTick += 1;
  updateCalledWarEndings(world);
  updateSealiftPrograms(world);
  updateEnclaveAbsorption(world);
  updateSubjectGovernments(world);
  updateExileGovernments(world);
  updateTerritorialClaims(world);
  updateForeignPoliticalInfluence(world);
  updateNationalPolitics(world);
  updateNationalistMovements(world);
  updateDiplomaticRelations(world);
  updateMilitaryAccess(world);
  updateFactions(world);
  updateFederations(world);
  updateCommerce(world);
  updateGovernorates(world);
  updateFrontierWorld(world);
  updateWorldCongress(world);
  updateWorldGames(world);
  updateEnvoyIncidents(world);
  updateSecretPacts(world);
  updateTribute(world);
  updateHolyOrders(world);
  updateTradeLeagues(world);
  updateNationalUnification(world);
  updateCoalitions(world);
  updateWarMediation(world);
  updateDefensePacts(world);
  updateBorderIncidents(world);
  updateTerritorialDeals(world);
  updatePeaceConferences(world);
  updateDiplomaticPeace(world);
  updatePlayerFronts(world);
  updateDiplomaticCrises(world);
  updateFactionSanctions(world);
  updateFactionWarCalls(world);
  updateAlliedWarRequests(world);
  updateVolunteers(world);
  updateWarDeclarations(world);
  updateSubjectRedistribution(world);
  updateCrisisDeployments(world);
  updateBudgetPolicies(world);
  updateTreasuries(world);
  updateMilitaryFunding(world);
  updateMobilization(world);
  beginAiGeographyEvaluation(world);
  updateSupplyAssessment(world);
  updateAnnexations(world);
  recoverDefeatedFormations(world);
  if (updateProduction(world) && world.supplyAssessment.maritimeLinks.length > 0) {
    // Recruitment uses the opening supply assessment. Refresh any affected sea links for later systems.
    updateSupplyAssessment(world);
  }
  updateIndustrialRecovery(world);
  repatriatePrisoners(world);
  updatePrisonerExchanges(world);
  updateResourceReparations(world);
  updateSubjectAutonomy(world);
  updateDemobilization(world);
  updateResearch(world);
  updateEquipmentRefits(world);
  updatePublicWorks(world);
  updateCoastalInvestment(world);
  updateFoodTrade(world);
  updateInternationalTrade(world);
  updatePopulationMigration(world);
  updateFoodSupply(world);
  updateGreatWorks(world);
  updateWorldOmens(world);
  updateSolarEclipses(world);
  updateBorderForts(world);
  updateLighthouses(world);
  updateEarthquakes(world);
  updatePirateBands(world);
  updateDefectingDistricts(world);
  updateStoneBridges(world);
  updateLocustSwarms(world);
  updateBorderMarkets(world);
  updateShipwrecks(world);
  updateMonasteries(world);
  updateRoyalRoads(world);
  updateTownCharters(world);
  updateLocalOmens(world);
  updateSisterCities(world);
  updateStatues(world);
  updateRebuiltCities(world);
  updateMetropolises(world);
  updateRelicReturns(world);
  updateHarvestFestivals(world);
  updateRuinTreasures(world);
  updateAmnesties(world);
  updatePeaceAnniversaries(world);
  updateRulers(world);
  updateProphecies(world);
  updateArmsRaces(world);
  updateRivalries(world);
  updateBorderWalls(world);
  updateClimate(world);
  updatePilgrimages(world);
  updateResistancePledges(world);
  updatePartisans(world);
  updateMutinies(world);
  updateScorchedEarth(world);
  updateHarbors(world);
  updatePhoenixCities(world);
  updateGrandGames(world);
  updateWarLoans(world);
  updateWildfires(world);
  updateSpringFloods(world);
  updateTsunamis(world);
  updateBrainDrain(world);
  updateBorderAmbition(world);
  updatePeakTerritory(world);
  updateFreeCities(world);
  updateCapitalMoves(world);
  updateBreadRiots(world);
  updatePeaceDividends(world);
  updateGreatFires(world);
  updateWinterAttrition(world);
  updateAutumnStorms(world);
  updateWarAftermath(world);
  updateContagion(world);
  updateWarTyphus(world);
  updateHungerRaids(world);
  updateFamousBattles(world);
  updateTerritorialGovernance(world);
  updateReligiousPersecution(world);
  updateGreatPeople(world);
  updateReligions(world);
  updateCultures(world);
  updateForcedDisplacement(world);
  updateArmsAid(world);
  updateTechnologyExchange(world);
  updateTechTheft(world);
  updateIsolationEffects(world);
  updateLandFronts(world);
  prepareFrontDistanceFields(world);
  // One topology/cutoff pass is shared by both offensive targeting and the
  // defensive consumer below.  It deliberately precedes allocation.
  updateBattlefieldTopology(world);
  updateSupplyCutoffAnalysis(world);
  updateSupplyDefense(world);
  updateSupplyRelief(world);
  updateCapitalDefense(world);
  const campaignStartedAt = world.instrumentation ? performance.now() : 0;
  updateWarCampaigns(world);
  world.instrumentation?.recordDuration("warCampaign.evaluation", performance.now() - campaignStartedAt);
  updateNationFrontPlans(world);
  updateRetreatPlans(world);
  cancelOffensiveOperationsForCapitalEmergency(world);
  updateStrategicReserves(world);
  updateReorganization(world);
  updateStrategicProgress(world);
  updateStalematePressure(world);
  updateNationFrontAllocations(world);
  updateFrontlineCoverage(world);
  updateOffensiveOperations(world);
  updateAmphibiousPlanning(world);
  updateCollapseAdvances(world);
  // Phase A observer runs after all strategic producers and has no consumers.
  updateStrategicThreatObservation(world);
  updateCommonThreatCoalitions(world);
}
