import { tr } from "../app/i18n";
import { getNationName } from "../sim/nation-identity";
import { getCoastalSupportModifier } from "../sim/coastal-support";
import { getNavalUnitOwnership } from "../sim/naval-strategy";
import type { UnitState } from "../sim/unit";
import type { WorldState } from "../sim/world-state";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";

const MISSION_KEYS = {
  ESCORT: "mnEscort", RAID: "mnRaid", INTERCEPT: "mnIntercept",
  BLOCKADE: "mnBlockade", SUPPORT: "mnSupport", RESERVE: "mnReserve",
} as const;

export function summarizeNavy(world: WorldState, nationId: NationId): {
  combatShips: number; transports: number; activeRoutes: number; totalRoutes: number;
} {
  const ships = world.units.filter((unit) => unit.nationId === nationId && unit.domain === "naval" && unit.manpower > 0);
  const links = world.supplyAssessment.maritimeLinks.filter((link) => link.nationId === nationId);
  return {
    combatShips: ships.filter((unit) => unit.type === "CombatShip").length,
    transports: ships.filter((unit) => unit.type === "TransportShip").length,
    activeRoutes: links.filter((link) => link.active).length, totalRoutes: links.length,
  };
}

export function formatNavalUnitStatus(world: WorldState, unit: UnitState): string | null {
  if (unit.domain !== "naval") return null;
  const owner = getNavalUnitOwnership(world, unit.id);
  if (!owner) return tr("nvAwaiting");
  if (owner.controller === "AMPHIBIOUS_OPERATION") {
    const operation = world.amphibiousOperations.operationByUnitId.get(unit.id)!;
    const role = owner.missionType === "ESCORT" ? tr("nvLandingEscort") : tr("nvTroopTransport");
    return tr("nvAmphibious", role, operation.destinationPortId, operation.phase);
  }
  if (owner.controller === "AMPHIBIOUS_CAPABILITY") {
    return tr("nvAssembling", owner.missionType === "ESCORT" ? tr("nvEscort") : tr("nvTransport"));
  }
  if (owner.controller === "MARITIME_LOGISTICS") {
    if (owner.missionType === "RESERVE") return tr("nvReserve");
    const convoy = owner.assignmentId ? world.supplyAssessment.convoys.convoyByLinkId.get(owner.assignmentId) : undefined;
    return convoy ? tr("nvConvoy", convoy.route.destinationPortId, convoy.state)
      : tr("nvPositioning");
  }
  const mission = world.supplyAssessment.navalStrategy.missionById.get(owner.missionId);
  if (!mission) return tr("nvAwaiting");
  const target = mission.targetCoastId ?? mission.targetPortId ?? mission.targetSeaRegionId;
  return tr("nvMission", tr(MISSION_KEYS[mission.type]), target ? ` → ${target}` : "", mission.status === "UNAVAILABLE" ? tr("nvUnavailable") : "");
}

export function formatCoastalSupportStatus(world: WorldState, coastId: MesoRegionId): string[] {
  const nations = new Set(world.supplyAssessment.navalStrategy.missions.filter((mission) =>
    mission.type === "SUPPORT" && mission.targetCoastId === coastId).map((mission) => mission.nationId));
  return [...nations].sort().slice(0, 3).map((nationId) => {
    const bonus = Math.round((getCoastalSupportModifier(world, nationId, coastId) - 1) * 100);
    return tr("ttShoreSupport", getNationName(world, nationId), bonus > 0 ? tr("ttShoreBonus", bonus) : tr("ttShoreOff"));
  });
}
