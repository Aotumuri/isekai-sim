import { getIdeologyName } from "../../app/ui-names";
import { foreignBackingLabel, regionalNegotiationLabel } from "../political-negotiation-labels";
import { getRegionalIdentityGrievance, grievanceLevel } from "../../sim/identity-grievances";
import { POPULATION_GROUPS } from "../../sim/regional-population";
import { slowTicksToDays } from "../../sim/time";
import { isStrategicResource, STRATEGIC_RESOURCE_NAMES } from "../../data/strategic-resources";
import { formatPopulationDistrict, isPopulationMode } from "../population-map";
import { getUnitTransportCapacity } from "../../sim/unit-capabilities";
import { getMapClaims } from "../claim-map-data";
import { getOwnerByMesoId } from "../../sim/world-cache";
import { getNationName, getNationIdeology } from "../../sim/nation-identity";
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
      `Faction: ${getNationFaction(world, nation.id)?.name ?? "Non-aligned"}`] : [region.isSea ? "Open sea" : "Unclaimed territory"];
    if (meso) {
      if (isPopulationMode(world.mapView.mode)) lines.push(...formatPopulationDistrict(world, meso.id, world.mapView.mode));
      if (world.mapView.farmland) {
        const land = world.agriculturalLand?.get(meso.id);
        if (land) lines.push(`Arable land ${Math.round(land.arableShare * 100)}% · Potential harvest ${land.harvest.toFixed(2)} / 10s`);
      }
      lines.push(`District ${meso.id.replace("meso-", "")}`);
      const owner = getOwnerByMesoId(world).get(meso.id), occupier = world.occupation.mesoById.get(meso.id);
      if (world.mapView.mode === "claims" && world.mapView.selectedNationId && meso.type !== "sea") {
        const focus = world.mapView.selectedNationId;
        const claim = getMapClaims(world, focus).find((item) => item.regionId === meso.id);
        lines.push(`Claims of: ${getNationName(world, focus)}`);
        if (owner === focus) lines.push("Home territory");
        else if (claim) {
          lines.push(`Claim strength: ${Math.round(claim.strength)} / 100`);
          if (claim.heldTicks > 0) lines.push(`Previously held: ${slowTicksToDays(claim.heldTicks)} days`);
          if (meso.resource) lines.push("Resource interest");
          if (claim.demanded) lines.push("Active territorial ultimatum");
        } else lines.push("No territorial claim");
      }
      const grievance = owner && getRegionalIdentityGrievance(world, meso.id, owner);
      if (grievance && (!occupier || occupier === owner) && grievanceLevel(grievance) >= 0.01) {
        lines.push(`Grievance: ${Math.round(grievanceLevel(grievance) * 100)}/100 · Local autonomy demand: ${Math.round(grievance.autonomyDemand * 100)}/100`);
        if (grievance.exclusion > 0.01) {
          lines.push(`Unequal treatment: ${POPULATION_GROUPS[grievance.dimension][grievance.group]} (${grievance.dimension === "faith" ? "religion" : grievance.dimension})`);
        } else lines.push("Past grievances persist");
        if (grievance.autonomyLoss > 0) lines.push("Recent loss of autonomy");
        if (grievance.hardship > 0.05) lines.push("Food shortage intensifies grievances");
      }
      const talks = world.regionalNegotiations?.get(meso.id);
      if (talks && talks.owner === owner) {
        const group = POPULATION_GROUPS[talks.dimension][talks.group];
        lines.push(`${regionalNegotiationLabel(talks)} · ${group}${occupier && occupier !== owner ? " · suspended under occupation" : ""}`, talks.reason);
        const backing = foreignBackingLabel(talks, (id) => getNationName(world, id));
        if (backing) lines.push(backing);
      }
      if (owner && occupier && owner !== occupier) lines.push(`Owned by: ${getNationName(world, owner)}`, `Occupied by: ${getNationName(world, occupier)}`);
    }
    if (meso?.building) lines.push(`Building: ${formatBuilding(meso.building)}`);
    if (meso?.resource) lines.push(`Resource: ${formatResource(meso.resource)}`);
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

function formatBuilding(building: MesoRegion["building"]): string {
  switch (building) {
    case "capital":
      return "Capital";
    case "city":
      return "City";
    case "port":
      return "Port";
    default:
      return "-";
  }
}

function formatResource(resource: MesoRegion["resource"]): string {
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
    return ["Units: 0"];
  }

  const lines: string[] = [`Units: ${units.length}`];
  const shown = units.slice(0, MAX_UNIT_LIST);
  for (const unit of shown) {
    const orgPercent = Math.round(unit.org * 100);
    lines.push(
      `Unit: ${world?.mapView?.mode && world.mapView.mode !== "debug" ? getNationName(world, unit.nationId) : unit.nationId} ${unit.type} (MP ${unit.manpower}, Org ${orgPercent}%)`,
    );
    const experience = Math.floor(unit.combatExperience ?? 0);
    if (experience > 0) lines.push(`Combat experience: ${experience} / 100`);
    if (world && unit.exileOriginId) lines.push(`Free forces of: ${getNationName(world, unit.exileOriginId)}`);
    if (unit.design && unit.design.generation > 0) lines.push(
      `Design: ${unit.design.manufacturerId} / Gen ${unit.design.generation} / Power x${unit.design.firepower.toFixed(2)} / Reliability x${unit.design.reliability.toFixed(2)}`,
    );
    if (unit.design && unit.design.generation > 0) lines.push(`Protection x${(unit.design.armor ?? 1).toFixed(2)} / Speed x${(unit.design.mobility ?? 1).toFixed(2)}${unit.type === "Infantry" ? ` / Handling x${(unit.design.handling ?? 1).toFixed(2)}` : ""}`);
    if (unit.type === "TransportShip") lines.push(`Cargo: ${unit.cargoUnits.length} / ${getUnitTransportCapacity(unit)} units`);
    const navalStatus = world ? formatNavalUnitStatus(world, unit) : null;
    if (navalStatus) lines.push(navalStatus);
    if (world && unit.volunteerOriginId) lines.push(`Volunteers from: ${getNationName(world, unit.volunteerOriginId)}`);
    const equipment = formatUnitEquipment(unit);
    if (equipment) {
      lines.push(`Eq: ${equipment}`);
    }
  }

  const remaining = units.length - shown.length;
  if (remaining > 0) {
    lines.push(`Units: +${remaining} more`);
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
