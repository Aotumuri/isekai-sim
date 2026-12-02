import type { SimulationSettings } from "../sim/simulation-settings";
import { WORLD_BALANCE } from "./balance";

export interface Range {
  min: number;
  max: number;
}

export type WorldMapPreset = "world-map" | "japan-scale";

export interface WorldConfig {
  systems?: Partial<SimulationSettings>;
  continentalLayout?: "oceanic" | WorldMapPreset;
  nationBorderStyle?: "terrain";
  width: number;
  height: number;
  microRegionCount: number;
  seed: number;
  jitter: number;
  elevationSeedRatio: number;
  elevationRidgeCount: number;
  elevationRidgeLengthRatio: number;
  elevationRidgeInertia: number;
  elevationCenterBiasStrength: number;
  elevationEdgeAvoidStrength: number;
  elevationSmoothingStrength: number;
  elevationFalloff: number;
  elevationSpread: number;
  elevationSeaLevel: number;
  elevationRange: Range;
  elevationLandRange: Range;
  elevationRidgePeakRange: Range;
  riverSourceCount: number;
  mesoLandCenterRatio: number;
  mesoSeaCenterRatio: number;
  mesoRiverCenterRatio: number;
  mesoMinCenterCount: number;
  resourceSteelRatio: number;
  resourceFuelRatio: number;
  resourceMinSteelDeposits: number;
  resourceMinFuelDeposits: number;
  nationEnabled: boolean;
  nationTargetMacroRegionsPerNation: number;
  nationMacroRegionSizeRange: Range;
  nationCityPerMacroRegion: number;
  nationMinCitiesPerNation: number;
  nationPortPerMacroRegion: number;
  nationMinPortsPerNation: number;
}

// const DEFAULT_SEED = 621903618650; // 二つの島
// const DEFAULT_SEED = 114693131459; // ドーナツ
// const DEFAULT_SEED = 695919685365; // 二つの大きな島

// ランダムよう
const DEFAULT_SEED = Math.floor(Math.random() * 1_000_000_000_000);

export function createDefaultWorldConfig(preset: WorldMapPreset = "world-map"): WorldConfig {
  return {
    ...createWorldConfig(4096, 2304, preset === "japan-scale" ? 160_000 : 320_000),
    continentalLayout: preset,
    nationBorderStyle: "terrain",
    systems: { politicalTurbulenceEnabled: true, harvestWeatherEnabled: true, colonizationEnabled: true, warCampaignEnabled: true, defeatedFormationsEnabled: true },
    nationTargetMacroRegionsPerNation: 6,
  };
}

export function createWorldConfig(width: number, height: number, maxMicroRegions = Infinity): WorldConfig {
  const { microRegion, elevation, river, mesoRegion, nation, resources } = WORLD_BALANCE;
  const area = Math.max(1, width * height);
  const microRegionCount = Math.min(maxMicroRegions, Math.max(microRegion.minCount, Math.floor(area * microRegion.density)));
  const riverSourceCount = Math.max(
    river.minSourceCount,
    Math.floor(microRegionCount * river.sourceCountRatio),
  );
  const resourceDeposits = resources.deposits;

  return {
    width,
    height,
    microRegionCount,
    seed: DEFAULT_SEED,
    jitter: microRegion.jitter,
    elevationSeedRatio: elevation.seedRatio,
    elevationRidgeCount: elevation.ridgeCount,
    elevationRidgeLengthRatio: elevation.ridgeLengthRatio,
    elevationRidgeInertia: elevation.ridgeInertia,
    elevationCenterBiasStrength: elevation.centerBiasStrength,
    elevationEdgeAvoidStrength: elevation.edgeAvoidStrength,
    elevationSmoothingStrength: elevation.smoothingStrength,
    elevationFalloff: elevation.falloff,
    elevationSpread: elevation.spread,
    elevationSeaLevel: elevation.seaLevel,
    elevationRange: { ...elevation.range },
    elevationLandRange: { ...elevation.landRange },
    elevationRidgePeakRange: { ...elevation.ridgePeakRange },
    riverSourceCount,
    mesoLandCenterRatio: mesoRegion.landCenterRatio,
    mesoSeaCenterRatio: mesoRegion.seaCenterRatio,
    mesoRiverCenterRatio: mesoRegion.riverCenterRatio,
    mesoMinCenterCount: mesoRegion.minCenterCount,
    resourceSteelRatio: resourceDeposits.steelRatio,
    resourceFuelRatio: resourceDeposits.fuelRatio,
    resourceMinSteelDeposits: resourceDeposits.minSteel,
    resourceMinFuelDeposits: resourceDeposits.minFuel,
    nationEnabled: nation.enabled,
    nationTargetMacroRegionsPerNation: nation.targetMacroRegionsPerNation,
    nationMacroRegionSizeRange: { ...nation.macroRegionSizeRange },
    nationCityPerMacroRegion: nation.cityPerMacroRegion,
    nationMinCitiesPerNation: nation.minCitiesPerNation,
    nationPortPerMacroRegion: nation.portPerMacroRegion,
    nationMinPortsPerNation: nation.minPortsPerNation,
  };
}
