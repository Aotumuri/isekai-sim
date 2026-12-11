import type { RecentAcquisition } from "./recent-acquisitions";
import type { RegionalNegotiation } from "./regional-negotiations";
import type { RegionalIdentityGrievance } from "./identity-grievances";
import type { DefeatedFormations } from "./defeated-formations";
import type { WarCampaignState } from "./war-campaign/state";
import type { PlayerNation } from "./player-nation";
import type { ResourceReparationTreaty } from "./resource-reparations";
import type { PeaceConference } from "./peace-conference";
import type { NationId } from "../worldgen/nation";
import type { AgriculturalLand } from "../worldgen/agricultural-land";
import type { PublicWork } from "./public-works";
import type { Annexation } from "./annexation";
import type { IndustrialRecovery } from "./industrial-recovery";
import type { RegionalPopulation } from "./regional-population";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WarNegotiationState } from "./war-negotiations";
import type { DomesticUnrestState } from "./domestic-unrest";
import type { ExileGovernmentState } from "./exile-government";
import type { VolunteerState } from "./volunteers";
import type { AlliedWarRequestsState } from "./allied-war-requests";
import type { MilitaryAccessState } from "./military-access";
import type { MobilizationState } from "./mobilization";
import type { TerritorialDealsState } from "./territorial-deals";
import type { TerritorialClaimsState } from "./territorial-claims";
import type { MapViewState } from "../render/map-view-state";
import type { FactionState } from "./factions";
import type { Ideology } from "./nation-identity";
import type { ArmsAidState } from "./arms-aid";
import type { InternationalTradeState } from "./international-trade";
import type { ResearchState } from "./research";
import type { DiplomacyState } from "./diplomacy";
import type { SimulationSettings, SimulationEvent } from "./simulation-settings";
import type { MicroRegion } from "../worldgen/micro-region";
import type { MicroRegionEdge } from "../worldgen/micro-region-edge";
import type { MacroRegion } from "../worldgen/macro-region";
import type { MesoRegion } from "../worldgen/meso-region";
import type { BattleState } from "./battles";
import type { NationRuntime } from "./nation-runtime";
import type { OccupationState } from "./occupation";
import type { SimTime } from "./time";
import type { UnitState } from "./unit";
import type { WarState } from "./war-state";
import type { SeededRng } from "../utils/seeded-rng";
import type { WorldCache } from "./world-cache";
import type { SimulationInstrumentation } from "./instrumentation";
import type { LandFrontState } from "./land-fronts";
import type { NationFrontPlanState } from "./nation-front-plans";
import type { NationFrontAllocationState } from "./nation-front-allocations";
import type { OffensiveOperationState } from "./offensive-operations";
import type { RetreatPlanState } from "./retreat-plans";
import type { CapitalDefenseState } from "./capital-defense";
import type { StrategicReserveState } from "./strategic-reserves";
import type { ReorganizationState } from "./reorganization";
import type { FrontlineCoverageState } from "./frontline-coverage";
import type { StalematePressureState } from "./stalemate-pressure";
import type { CollapseAdvanceState } from "./collapse-advance";
import type { StrategicProgressState } from "./strategic-progress";
import type { BattlefieldTopologyState } from "./battlefield-topology";
import type { SupplyAssessmentState } from "./supply-assessment";
import type { IsolationEffectsState } from "./isolation-effects";
import type { ProductionDiagnosticsState } from "./production";
import type { SupplyCutoffAnalysisState } from "./supply-cutoff";
import type { SupplyDefenseState } from "./supply-defense";
import type { SupplyReliefState } from "./supply-relief";
import type { AmphibiousOperationState } from "./amphibious";
import type { StrategicThreatObservationState } from "./strategic-threat-observation";
import type { WarIntentState } from "./war-intent";
import type { CommonThreatCoalitionState } from "./common-threat-coalitions";

export interface WorldState {
  defeatedFormations?: DefeatedFormations;
  warCampaigns?: WarCampaignState;
  playerNation?: PlayerNation;
  /** Optional random interventions; absent or disabled by default. */
  /** Timeline of the sandbox player's interventions. */
  divineLog?: import("./divine-log").DivineLogEntry[];
  /** Weather painted onto districts by a god. */
  districtWeather?: Map<MesoRegionId, import("./district-weather").DistrictWeather>;
  /** Ruins of vanished nations' capitals. */
  ruins?: import("./ruins").Ruin[];
  /** Bread-riot bookkeeping: hungry years in a row and the year of the last riot, per nation. */
  breadRiots?: { lastYear: number; hungryYears: Map<string, number>; lastRiotYear: Map<string, number> };
  /** Each nation's territory at its peak, and the year it was last updated. */
  peakTerritory?: Map<import("../worldgen/nation").NationId, import("./peak-territory").PeakTerritory>;
  peakTerritoryYear?: number;
  /** Districts that used to hold a nation's capital, oldest first. */
  oldCapitals?: { districtId: import("../worldgen/meso-region").MesoRegionId; nationId: import("../worldgen/nation").NationId; tick: number }[];
  /** Short-lived fire and raid marks drawn on the map. */
  eventMarks?: import("./outbreaks").EventMark[];
  /** In-world year free cities last ran. */
  freeCityYear?: number;
  /** In-world year capital moves last ran. */
  capitalMoveYear?: number;
  /** In-world year autumn storms last ran. */
  autumnStormYear?: number;
  /** Slow-tick year camp fever last ran. */
  warTyphusYear?: number;
  /** Years of world peace so far, and the year last counted. */
  peaceDividends?: { lastYear: number; peaceYears: number };
  /** In-world year great fires last ran. */
  greatFireYear?: number;
  /** In-world year winter attrition last ran. */
  winterAttritionYear?: number;
  /** Wars watched by the aftermath system, by war id. */
  watchedWars?: Map<string, import("./war-aftermath").WatchedWar>;
  /** Epidemics already considered for cross-border spread, as "nation:tick". */
  contagionHandled?: Set<string>;
  /** Recent epidemics and refugee flows, for map display. */
  epidemics?: import("./outbreaks").Epidemic[];
  /** Yearly hunger-raid bookkeeping. */
  hungerRaids?: { lastYear: number; lastRaid: Map<string, number> };
  /** Battles that earned a name, oldest first. */
  famousBattles?: import("./famous-battles").FamousBattle[];
  /** Slow tick each "source>host" asylum bargain was last announced. */
  asylumLedger?: Map<string, number>;
  refugeeFlows?: import("./outbreaks").RefugeeFlow[];
  /** Arms races between tense neighbours. */
  climateEra?: import("./climate").ClimateEra;
  borderAmbitionYear?: number;
  /** Diagnostics: lengths in days of ended wars, with and without a resistance pledge. */
  warLengthStats?: { starts: Map<string, number>; pledgedDays: number[]; otherDays: number[] };
  brainDrainYear?: number;
  /** Great people who emigrated so far, for diagnostics. */
  brainDrainCount?: number;
  tsunamiYear?: number;
  /** Tsunamis so far, for diagnostics. */
  tsunamiCount?: number;
  /** Year of the last spring-flood check. */
  floodYear?: number;
  /** Spring floods so far, for diagnostics. */
  floodCount?: number;
  /** Year of the last wildfire check. */
  wildfireYear?: number;
  /** Wildfires so far, for diagnostics. */
  wildfireCount?: number;
  loanYear?: number;
  /** War loans defaulted so far. */
  loanDefaultCount?: number;
  warLoans?: import("./war-loans").WarLoan[];
  /** War loans made so far, for diagnostics. */
  loanCount?: number;
  gamesYear?: number;
  /** Grand Games held so far, for diagnostics. */
  gamesCount?: number;
  harborYear?: number;
  /** Year of the last phoenix-city check. */
  phoenixYear?: number;
  /** Ruined capitals rebuilt so far. */
  phoenixCount?: number;
  /** Harbors founded so far, for diagnostics. */
  harborCount?: number;
  /** Pirate bands now lurking off ports. */
  pirateBands?: import("./pirate-bands").PirateBand[];
  /** Year of the last pirate review. */
  pirateYear?: number;
  /** Pirate bands that have appeared so far. */
  pirateCount?: number;
  /** Pirate bands crushed so far. */
  pirateCrushCount?: number;
  /** Year of the last defection roll. */
  defectionYear?: number;
  /** Districts that defected to a neighbour so far. */
  defectionCount?: number;
  /** River districts spanned by a bridge. */
  bridges?: import("../worldgen/meso-region").MesoRegionId[];
  /** Year of the last bridge check. */
  bridgeYear?: number;
  /** Bridges built so far. */
  bridgeCount?: number;
  /** Year of the last locust roll. */
  locustYear?: number;
  /** Locust swarms so far. */
  locustCount?: number;
  /** Year of the last earthquake roll. */
  quakeYear?: number;
  /** Earthquakes so far. */
  quakeCount?: number;
  /** Markets opened between friendly neighbours. */
  borderMarkets?: import("./border-markets").BorderMarket[];
  /** Year of the last market check. */
  marketYear?: number;
  /** Markets opened so far. */
  marketCount?: number;
  /** Year of the last shipwreck check. */
  shipwreckYear?: number;
  /** Ships lost to storms so far. */
  shipwreckCount?: number;
  /** Districts holding a monastery. */
  monasteries?: import("../worldgen/meso-region").MesoRegionId[];
  /** Year of the last monastery check. */
  monasteryYear?: number;
  /** Monasteries founded so far. */
  monasteryCount?: number;
  /** Ports with a lighthouse. */
  lighthouses?: import("../worldgen/meso-region").MesoRegionId[];
  /** Year of the last lighthouse check. */
  lighthouseYear?: number;
  /** Lighthouses built so far. */
  lighthouseCount?: number;
  scorchedYear?: number;
  /** Cities burned by scorched earth so far, for diagnostics. */
  scorchedCount?: number;
  mutinyYear?: number;
  /** Mutinies so far, for diagnostics. */
  mutinyCount?: number;
  partisanYear?: number;
  /** Districts liberated by partisans so far, for diagnostics. */
  partisanCount?: number;
  resistancePledges?: import("./resistance-pledges").ResistancePledge[];
  /** Resistance pledges made so far, for diagnostics. */
  resistancePledgeCount?: number;
  pilgrimageYear?: number;
  /** Pilgrimages made so far, for diagnostics. */
  pilgrimageCount?: number;
  /** Walls raised against rivals. */
  borderWalls?: import("./border-walls").BorderWall[];
  /** Year of the last border-wall check. */
  wallYear?: number;
  rivalries?: import("./rivalries").RivalryState;
  armsRaces?: { list: import("./arms-race").ArmsRace[]; lastYear: number };
  /** Prophecies awaiting judgment. */
  prophecies?: { list: import("./prophecies").Prophecy[]; lastYear: number };
  chaos?: { enabled: boolean; nextDay: number };
  domesticUnrest?: DomesticUnrestState;
  peaceConferences?: PeaceConference[];
  nextPeaceConferenceId?: number;
  warNegotiations?: WarNegotiationState;
  resourceReparations?: ResourceReparationTreaty[];
  exileGovernments?: ExileGovernmentState;
  militaryAccess?: MilitaryAccessState;
  volunteers?: VolunteerState;
  alliedWarRequests?: AlliedWarRequestsState;
  mobilization?: MobilizationState;
  territorialClaims?: TerritorialClaimsState;
  territorialDeals?: TerritorialDealsState;
  settings?: SimulationSettings;
  diplomacy?: DiplomacyState;
  research?: ResearchState;
  tradeEmbargoes?: Map<NationId, Set<NationId>>;
  internationalTrade?: InternationalTradeState;
  /** Market prices, trade hubs, economic cycles, guilds and mercenaries. */
  commerce?: import("./commerce-state").CommerceState;
  lastTaxCollectionTick?: number;
  publicWorks?: Map<MesoRegionId, PublicWork>;
  recentAcquisitions?: Map<MesoRegionId, RecentAcquisition>;
  annexations?: Map<MesoRegionId, Annexation>;
  /** Governorates over annexed districts, by id. */
  governorates?: Map<string, import("./governorates").Governorate>;
  nextGovernorateNumber?: number;
  lastGovernorateYear?: number;
  /** In-world year of the last congress, and of the last year it was considered. */
  lastCongressYear?: number;
  /** Year of the most recent world games. */
  lastGamesYear?: number;
  /** The most recent coalition against an overwhelming power. */
  lastCoalition?: { hegemonId: import("../worldgen/nation").NationId; year: number };
  /** Hidden pacts between nations that have not yet been revealed. */
  /** Trade leagues built on chains of customs unions. */
  tradeLeagues?: import("./trade-leagues").TradeLeague[];
  /** Holy orders founded by nations with a state faith. */
  /** Slow tick at which each nation last lost its holy order. */
  holyOrderCooldowns?: Map<import("../worldgen/nation").NationId, number>;
  holyOrders?: import("./holy-orders").HolyOrder[];
  /** Tributary relationships between powers and weak neighbours. */
  tributes?: import("./tribute").Tribute[];
  secretPacts?: import("./secret-pacts").SecretPact[];
  lastMediationYear?: number;
  lastCongressCheckYear?: number;
  industrialRecovery?: Map<MesoRegionId, IndustrialRecovery>;
  regionalPopulations?: Map<MesoRegionId, RegionalPopulation>;
  /** Religions, their districts and holy cities. */
  religions?: import("./religions").ReligionState;
  /** Famous scholars, artists, generals and prophets. */
  greatPeople?: import("./great-people").GreatPeopleState;
  /** Cultural spheres and the leading culture. */
  cultures?: import("./cultures").CultureState;
  lastFoodTick?: number;
  /** In-world year of the last announced comet. */
  lastOmenYear?: number;
  /** Year of the last solar eclipse. */
  lastEclipseYear?: number;
  /** Victory parades held so far. */
  paradeCount?: number;
  /** Forts raised on tense frontiers. */
  borderForts?: import("./border-forts").BorderFort[];
  /** Year of the last fort check. */
  fortYear?: number;
  /** Forts built so far. */
  fortCount?: number;
  /** Roads linking capitals to cities. */
  royalRoads?: import("./royal-roads").RoyalRoad[];
  /** Year of the last road check. */
  roadYear?: number;
  /** Roads built so far. */
  roadCount?: number;
  /** Year of the last town-charter check. */
  charterYear?: number;
  /** Towns chartered so far. */
  charterCount?: number;
  /** Year of the last local-omen check. */
  localOmenYear?: number;
  /** Local omens seen so far. */
  localOmenCount?: number;
  /** Twinned cities of friendly neighbours. */
  sisterCities?: import("./sister-cities").SisterCities[];
  /** Year of the last twinning check. */
  twinYear?: number;
  /** Twinnings made so far. */
  twinCount?: number;
  /** War memorials raised so far. */
  memorialCount?: number;
  /** Heroes of risings waiting for statues. */
  folkHeroes?: import("./folk-heroes").FolkHero[];
  /** Year of the last statue check. */
  statueYear?: number;
  /** Statues raised so far. */
  statueCount?: number;
  /** Razed cities waiting to be rebuilt. */
  razedCities?: import("./rebuilt-cities").RazedCity[];
  /** Year of the last rebuilding check. */
  rebuildYear?: number;
  /** Cities rebuilt so far. */
  rebuildCount?: number;
  /** Year of the last metropolis check. */
  metropolisYear?: number;
  /** District currently crowned the world's largest city. */
  metropolisId?: string;
  /** Current holder of each nation's relic, by the nation it originated with. */
  relicHolders?: Map<import("../worldgen/nation").NationId, import("../worldgen/nation").NationId>;
  /** Relics captured so far. */
  relicCaptureCount?: number;
  /** Year of the last relic-return check. */
  relicReturnYear?: number;
  /** Relics returned so far. */
  relicReturnCount?: number;
  /** Relics given as dowries so far. */
  relicDowryCount?: number;
  /** Revenge vows sworn so far. */
  vowCount?: number;
  /** Year of the last harvest-festival check. */
  festivalYear?: number;
  /** Harvest festivals held so far. */
  festivalCount?: number;
  /** Year of the last ruin-treasure check. */
  ruinTreasureYear?: number;
  /** Hoards unearthed so far. */
  ruinTreasureCount?: number;
  /** Year of the last amnesty check. */
  amnestyYear?: number;
  /** Amnesties granted so far. */
  amnestyCount?: number;
  /** Year of the last peace-anniversary check. */
  anniversaryYear?: number;
  /** Peace anniversaries celebrated so far. */
  anniversaryCount?: number;
  lastProductionSlowTick?: number;
  irrigatedDistricts?: Set<MesoRegionId>;
  agriculturalLand?: Map<MesoRegionId, AgriculturalLand>;
  populationRevision?: number;
  populationPolicyRevision?: number;
  regionalNegotiations?: Map<MesoRegionId, RegionalNegotiation>;
  identityGrievances?: Map<MesoRegionId, RegionalIdentityGrievance>;
  armsAid?: ArmsAidState;
  worldSeed?: number;
  customIdeologies?: Ideology[];
  factions?: FactionState;
  mapView?: MapViewState;
  events?: SimulationEvent[];
  width: number;
  height: number;
  microRegions: MicroRegion[];
  microRegionEdges: MicroRegionEdge[];
  mesoRegions: MesoRegion[];
  macroRegions: MacroRegion[];
  nations: NationRuntime[];
  wars: WarState[];
  battles: BattleState[];
  occupation: OccupationState;
  /** How surrenders have ended so far. */
  surrenderOutcomes?: import("./surrender").SurrenderOutcomes;
  landFronts: LandFrontState;
  frontPlans: NationFrontPlanState;
  frontAllocations: NationFrontAllocationState;
  frontlineCoverage: FrontlineCoverageState;
  offensiveOperations: OffensiveOperationState;
  retreatPlans: RetreatPlanState;
  capitalDefense: CapitalDefenseState;
  strategicReserves: StrategicReserveState;
  reorganization: ReorganizationState;
  strategicProgress: StrategicProgressState;
  /** Completed strategic snapshot consumed on the following slow tick. */
  strategicThreatObservation: StrategicThreatObservationState;
  warIntent: WarIntentState;
  commonThreatCoalitions: CommonThreatCoalitionState;
  battlefieldTopology: BattlefieldTopologyState;
  supplyAssessment: SupplyAssessmentState;
  isolationEffects: IsolationEffectsState;
  productionDiagnostics: ProductionDiagnosticsState;
  supplyCutoffs: SupplyCutoffAnalysisState;
  supplyDefense: SupplyDefenseState;
  supplyRelief: SupplyReliefState;
  amphibiousOperations: AmphibiousOperationState;
  stalematePressure: StalematePressureState;
  collapseAdvances: CollapseAdvanceState;
  mapVersion: number;
  /** Bumped when the land/sea shape itself changes, so the terrain can be redrawn. */
  terrainVersion?: number;
  territoryVersion: number;
  buildingVersion: number;
  units: UnitState[];
  unitIdCounter: number;
  simRng: SeededRng;
  cache: WorldCache;
  time: SimTime;
  /** Unclaimed lands that nations can explore and settle. */
  frontier?: import("./frontier").FrontierState;
  /** Nation whose fleet rules the waves. */
  navalSupremacy?: import("./naval-power").NavalSupremacy;
  /** Pirate havens raiding the sea lanes. */
  piracy?: import("./piracy").PiracyState;
  instrumentation?: SimulationInstrumentation;
}
