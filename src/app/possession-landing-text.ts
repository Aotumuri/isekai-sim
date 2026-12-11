// Turns landing issues and landing stages into deck text.
import type { PlayerLandingIssue, PlayerLandingStage, PlayerLandingStatus } from "../sim/player-landings";
import { tr } from "./i18n";
import { districtName } from "./territory-controls";

const ISSUE_KEYS = {
  "not-enemy": "pcLandingIssueNotEnemy",
  "not-coast": "pcLandingIssueNotCoast",
  "no-departure-port": "pcLandingIssueNoDeparturePort",
  "no-sea-route": "pcLandingIssueNoSeaRoute",
  "already-planned": "pcLandingIssueAlreadyPlanned",
  "too-many-units": "pcLandingIssueTooManyUnits",
} as const satisfies Record<PlayerLandingIssue, string>;

const STAGE_KEYS = {
  "waiting-transport": "pcLandingStageWaitingTransport",
  "waiting-escort": "pcLandingStageWaitingEscort",
  "waiting-troops": "pcLandingStageWaitingTroops",
  gathering: "pcLandingStageGathering",
  ready: "pcLandingStageReady",
  sailing: "pcLandingStageSailing",
  landed: "pcLandingStageLanded",
  "beaten-back": "pcLandingStageBeatenBack",
  "called-off": "pcLandingStageCalledOff",
} as const satisfies Record<PlayerLandingStage, string>;

/**
 * Explains why a landing cannot be planned.
 *
 * @param issue The planner's reason, or null when the reason is unknown.
 */
export function describeLandingIssue(issue: PlayerLandingIssue | null): string {
  return tr(issue ? ISSUE_KEYS[issue] : "pcLandingFailed");
}

/**
 * Describes one planned landing in a single line.
 *
 * @param landing The landing to describe.
 */
export function describeLanding(landing: PlayerLandingStatus): string {
  const line = tr("pcLandingRow", districtName(landing.destinationId), tr(STAGE_KEYS[landing.stage]),
    landing.transports.have, landing.transports.need, landing.escorts.have, landing.escorts.need, landing.troops.have, landing.troops.need);
  return landing.etaDays !== null ? line + tr("pcLandingEta", landing.etaDays) : line;
}
