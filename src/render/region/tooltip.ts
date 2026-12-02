import { tr } from "../../app/i18n";
import { getFamilyName, getResourceName, getIdeologyName } from "../../app/ui-names";
import { foreignBackingLabel, regionalNegotiationLabel } from "../political-negotiation-labels";
import { getRegionalIdentityGrievance, grievanceLevel } from "../../sim/identity-grievances";
import { POPULATION_GROUPS } from "../../sim/regional-population";
import { slowTicksToDays } from "../../sim/time";
import { isStrategicResource, STRATEGIC_RESOURCE_NAMES } from "../../data/strategic-resources";
import { formatPopulationDistrict, getPopulationLabel, isPopulationMode } from "../population-map";
import { getUnitTransportCapacity } from "../../sim/unit-capabilities";
import { getMapClaims } from "../claim-map-data";
import { getOwnerByMesoId } from "../../sim/world-cache";
import { getNationName, getNationIdeology } from "../../sim/nation-identity";
import { formatFrontierLines } from "../frontier-status";
import { getNationFaction } from "../../sim/factions";
import { formatCoastalSupportStatus, formatNavalUnitStatus } from "../naval-status";
import type { WorldState } from "../../sim/world-state";
import { EQUIPMENT_CATALOG } from "../../data/equipment-catalog";
import type { UnitState } from "../../sim/unit";
import type { MacroRegion } from "../../worldgen/macro-region";
import type { MesoRegion } from "../../worldgen/meso-region";
import type { MicroRegion } from "../../worldgen/micro-region";
import type { Nation } from "../../worldgen/nation";

export function formatRegionTooltip(
  region: MicroRegion,
  meso: MesoRegion | null,
  macro: MacroRegion | null,
  nation: Nation | null,
  units: UnitState[],
  world?: WorldState,
): string {
  if (world?.mapView && world.mapView.mode !== "debug") {
    const lines = nation ? [getNationName(world, nation.id), getIdeologyName(getNationIdeology(world, nation.id)),
      tr("ttFaction", getNationFaction(world, nation.id)?.name ?? tr("nonAligned"))] : [region.isSea ? tr("ttOpenSea") : tr("ttUnclaimed")];
    if (meso) {
      if (isPopulationMode(world.mapView.mode)) lines.push(...formatPopulationDistrict(world, meso.id, world.mapView.mode));
      if (world.mapView.farmland) {
        const land = world.agriculturalLand?.get(meso.id);
        if (land) lines.push(tr("ttArable", Math.round(land.arableShare * 100), land.harvest.toFixed(2)));
      }
      lines.push(tr("ttDistrict", meso.id.replace("meso-", "")));
      lines.push(...formatFrontierLines(world, meso.id));
      const owner = getOwnerByMesoId(world).get(meso.id), occupier = world.occupation.mesoById.get(meso.id);
      if (world.mapView.mode === "claims" && world.mapView.selectedNationId && meso.type !== "sea") {
        const focus = world.mapView.selectedNationId;
        const claim = getMapClaims(world, focus).find((item) => item.regionId === meso.id);
        lines.push(tr("ttClaimsOf", getNationName(world, focus)));
        if (owner === focus) lines.push(tr("claimHome"));
        else if (claim) {
          lines.push(tr("ttClaimStrength", Math.round(claim.strength)));
          if (claim.heldTicks > 0) lines.push(tr("ttPrevHeld", slowTicksToDays(claim.heldTicks)));
          if (meso.resource) lines.push(tr("ttResourceInterest"));
          if (claim.demanded) lines.push(tr("ttActiveUltimatum"));
        } else lines.push(tr("ttNoClaim"));
      }
      const grievance = owner && getRegionalIdentityGrievance(world, meso.id, owner);
      if (grievance && (!occupier || occupier === owner) && grievanceLevel(grievance) >= 0.01) {
        lines.push(tr("ttGrievance", Math.round(grievanceLevel(grievance) * 100), Math.round(grievance.autonomyDemand * 100)));
        if (grievance.exclusion > 0.01) {
          lines.push(tr("ttUnequal", POPULATION_GROUPS[grievance.dimension][grievance.group]!, getPopulationLabel(grievance.dimension)));
        } else lines.push(tr("ttPastGrievances"));
        if (grievance.autonomyLoss > 0) lines.push(tr("ttLostAutonomy"));
        if (grievance.hardship > 0.05) lines.push(tr("ttFoodShortage"));
      }
      const talks = world.regionalNegotiations?.get(meso.id);
      if (talks && talks.owner === owner) {
        const group = POPULATION_GROUPS[talks.dimension][talks.group];
        lines.push(`${regionalNegotiationLabel(talks)} · ${group}${occupier && occupier !== owner ? tr("ttSuspended") : ""}`, talks.reason);
        const backing = foreignBackingLabel(talks, (id) => getNationName(world, id));
        if (backing) lines.push(backing);
      }
      if (owner && occupier && owner !== occupier) lines.push(tr("ttOwnedBy", getNationName(world, owner)), tr("ttOccupiedBy", getNationName(world, occupier)));
    }
    if (meso?.building) lines.push(tr("ttBuilding", formatBuilding(meso.building, true)));
    if (meso?.resource) lines.push(tr("ttResource", formatResource(meso.resource, true)));
    if (meso) lines.push(...formatCoastalSupportStatus(world, meso.id));
    lines.push(...formatUnitLines(units, world));
    return lines.join("\n");
  }
  const terrain = region.isSea ? "Sea" : region.isRiver ? "River" : "Land";
  const elevation = region.elevation.toFixed(3);

  const lines: string[] = [
    `Micro: ${region.id}`,
    `Type: ${terrain}`,
    `Elevation: ${elevation}`,
  ];

  if (meso) {
    lines.push(`Meso: ${meso.id} (${meso.type}, micro ${meso.microRegionIds.length})`);
    lines.push(`Meso Center: ${formatVec2(meso.center)}`);
    lines.push(formatMesoNeighborSummary(meso));
    const neighborList = formatMesoNeighborList(meso);
    if (neighborList) {
      lines.push(neighborList);
    }
    lines.push(
      meso.building ? `Building: ${formatBuilding(meso.building)}` : "Building: -",
    );
    lines.push(
      meso.resource ? `Resource: ${formatResource(meso.resource)}` : "Resource: -",
    );
  } else {
    lines.push("Meso: -");
    lines.push("Meso Center: -");
    lines.push("Meso Neighbors: -");
    lines.push("Building: -");
    lines.push("Resource: -");
  }

  lines.push(macro ? `Macro: ${macro.id} (${macro.isCore ? "Core" : "Remote"})` : "Macro: -");
  lines.push(nation ? `Nation: ${nation.id}` : "Nation: -");
  if (meso && world) lines.push(...formatCoastalSupportStatus(world, meso.id));
  lines.push(...formatUnitLines(units, world));

  return lines.join("\n");
}

function formatBuilding(building: MesoRegion["building"], localized = false): string {
  switch (building) {
    case "capital":
      return localized ? tr("bCapital") : "Capital";
    case "city":
      return localized ? tr("bCity") : "City";
    case "port":
      return localized ? tr("bPort") : "Port";
    default:
      return "-";
  }
}

function formatResource(resource: MesoRegion["resource"], localized = false): string {
  if (localized && resource) return getResourceName(resource);
  if (isStrategicResource(resource)) return STRATEGIC_RESOURCE_NAMES[resource];
  switch (resource) {
    case "steel":
      return "Steel";
    case "fuel":
      return "Fuel";
    default:
      return "-";
  }
}

const MAX_NEIGHBOR_LIST = 6;
const MAX_UNIT_LIST = 6;
const MAX_EQUIPMENT_LIST = 4;

function formatMesoNeighborSummary(meso: MesoRegion): string {
  const riverCount = meso.neighbors.reduce((count, neighbor) => {
    return count + (neighbor.hasRiver ? 1 : 0);
  }, 0);
  return `Meso Neighbors: ${meso.neighbors.length} (river ${riverCount})`;
}

function formatMesoNeighborList(meso: MesoRegion): string | null {
  if (meso.neighbors.length === 0) {
    return null;
  }

  const shown = meso.neighbors.slice(0, MAX_NEIGHBOR_LIST).map((neighbor) => {
    return neighbor.hasRiver ? `${neighbor.id}~R` : neighbor.id;
  });
  const remaining = meso.neighbors.length - shown.length;
  const suffix = remaining > 0 ? `, +${remaining}` : "";
  return `Meso Links: ${shown.join(", ")}${suffix}`;
}

function formatVec2(pos: MesoRegion["center"]): string {
  return `${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}`;
}

function formatUnitLines(units: UnitState[], world?: WorldState): string[] {
  if (units.length === 0) {
    return [tr("ttUnits", 0)];
  }

  const lines: string[] = [tr("ttUnits", units.length)];
  const shown = units.slice(0, MAX_UNIT_LIST);
  for (const unit of shown) {
    const orgPercent = Math.round(unit.org * 100);
    lines.push(
      tr("ttUnitLine", world?.mapView?.mode && world.mapView.mode !== "debug" ? getNationName(world, unit.nationId) : unit.nationId, getFamilyName(unit.type), unit.manpower, orgPercent),
    );
    const experience = Math.floor(unit.combatExperience ?? 0);
    if (experience > 0) lines.push(tr("ttExperience", experience));
    if (world && unit.exileOriginId) lines.push(tr("ttFreeForces", getNationName(world, unit.exileOriginId)));
    if (unit.design && unit.design.generation > 0) lines.push(
      tr("ttDesign", unit.design.manufacturerId, unit.design.generation, unit.design.firepower.toFixed(2), unit.design.reliability.toFixed(2)),
    );
    if (unit.design && unit.design.generation > 0) lines.push(tr("ttDesignProtection", (unit.design.armor ?? 1).toFixed(2), (unit.design.mobility ?? 1).toFixed(2)) + (unit.type === "Infantry" ? tr("ttDesignHandling", (unit.design.handling ?? 1).toFixed(2)) : ""));
    if (unit.type === "TransportShip") lines.push(tr("ttCargo", unit.cargoUnits.length, getUnitTransportCapacity(unit)));
    const navalStatus = world ? formatNavalUnitStatus(world, unit) : null;
    if (navalStatus) lines.push(navalStatus);
    if (world && unit.volunteerOriginId) lines.push(tr("ttVolunteers", getNationName(world, unit.volunteerOriginId)));
    const equipment = formatUnitEquipment(unit);
    if (equipment) {
      lines.push(tr("ttEquipment", equipment));
    }
  }

  const remaining = units.length - shown.length;
  if (remaining > 0) {
    lines.push(tr("ttMoreUnits", remaining));
  }

  return lines;
}

function formatUnitEquipment(unit: UnitState): string | null {
  if (unit.equipment.length === 0) {
    return null;
  }

  const shown = unit.equipment.slice(0, MAX_EQUIPMENT_LIST).map((slot) => {
    const name = EQUIPMENT_CATALOG[slot.equipmentKey]?.name ?? slot.equipmentKey;
    const fillPercent = Math.round(slot.fill * 100);
    return `${name} ${fillPercent}%`;
  });
  const remaining = unit.equipment.length - shown.length;
  const suffix = remaining > 0 ? `, +${remaining}` : "";
  return `${shown.join(", ")}${suffix}`;
}
