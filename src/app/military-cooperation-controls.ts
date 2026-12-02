import { tr } from "./i18n";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { getNationName } from "../sim/nation-identity";
import { getRelation } from "../sim/diplomacy";
import { getWarDeclarationMode } from "../sim/simulation-settings";
import { grantMilitaryAccess, requestMilitaryAccess, revokeMilitaryAccess, hasMilitaryAccess, stageMilitaryUnits, withdrawMilitaryVisitors } from "../sim/military-access";
import { requestAlliedWarEntry, respondToAlliedWarRequest, withdrawAlliedWarRequest } from "../sim/allied-war-requests";
import { sendVolunteers, recallVolunteers, dismissVolunteers } from "../sim/volunteers";
import { allFieldUnits } from "../sim/mobilization";
const STATUS_KEYS = { pending: "stPending", accepted: "stAccepted", declined: "stDeclined", expired: "stExpired", stale: "stStale", withdrawn: "stWithdrawn",
  outbound: "stOutbound", active: "stActive", "recall-requested": "stRecall", returning: "stReturning", completed: "stCompleted", lost: "stLost", integrated: "stIntegrated" } as const;
const statusLabel = (status: keyof typeof STATUS_KEYS): string => tr(STATUS_KEYS[status]);
const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
export function attachMilitaryCooperationControls(root: HTMLElement, world: WorldState, selected: () => NationId, partner: () => NationId,
  feedback: (message: string) => void): { update: () => void } {
  root.innerHTML = `<details><summary>${tr("mcTitle")}</summary><p class="society-note" data-cooperation-view="trust"></p>
    <h3>${tr("mcAccessTitle")}</h3><p class="society-note">${tr("mcAccessNote")}</p><div data-cooperation-view="access"></div>
    <div class="society-actions"><button type="button" data-cooperation-action="grant">${tr("mcGrant")}</button><button type="button" data-cooperation-action="request-access">${tr("mcRequest")}</button><button type="button" data-cooperation-action="revoke">${tr("mcRevoke")}</button></div>
    <label>${tr("mcCount")}<input type="number" min="1" max="5" step="1" value="2" aria-label="${tr("mcCountAria")}" data-cooperation-control="count"></label>
    <div class="society-actions"><button type="button" data-cooperation-action="stage">${tr("mcStage")}</button><button type="button" data-cooperation-action="withdraw-visitors">${tr("mcWithdraw")}</button></div>
    <p class="society-note">${tr("mcStageNote")}</p>
    <h3>${tr("mcCallTitle")}</h3><p class="society-note">${tr("mcCallNote")}</p><label>${tr("mcWarAgainst")}<select aria-label="${tr("mcCallAria")}" data-cooperation-control="enemy"></select></label><button type="button" data-cooperation-action="call">${tr("mcCall")}</button>
    <div data-cooperation-view="requests"></div>
    <h3>${tr("mcVolTitle")}</h3><p class="society-note">${tr("mcVolNote")}</p>
    <button type="button" data-cooperation-action="volunteers">${tr("mcVolSend")}</button><div data-cooperation-view="volunteers"></div>
    <p class="society-note">${tr("mcVolNote2")}</p></details>`;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-cooperation-view="${name}"]`)!;
  const input = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-cooperation-control="${name}"]`)!;
  let enemyKey = "", contentKey = "";
  const update = () => {
    const a = selected(), b = partner(); if (!a || !b) return;
    const relation = getRelation(world, a, b), wars = world.wars.filter((war) => war.nationAId === a || war.nationBId === a);
    const key = `${a}:${wars.map((war) => `${war.id}:${war.startedAtFastTick}`).join("|")}`;
    if (key !== enemyKey) {
      enemyKey = key; const old = input("enemy").value;
      input("enemy").innerHTML = wars.map((war) => { const id = war.nationAId === a ? war.nationBId : war.nationAId; return `<option value="${esc(id)}">${esc(getNationName(world, id))}</option>`; }).join("") || `<option value="">${tr("mcNoActiveWars")}</option>`;
      if (wars.some((war) => war.nationAId === old || war.nationBId === old)) input("enemy").value = old;
    }
    view("trust").textContent = tr("mcPartnerLine", getNationName(world, b), Math.round(relation.opinion), Math.round(relation.trust));
    const guests = hasMilitaryAccess(world, b, a), hosts = hasMilitaryAccess(world, a, b);
    view("access").textContent = `${guests ? tr("mcAccessGuests") : tr("mcAccessNoGuests")} ${hosts ? tr("mcAccessHosts") : tr("mcAccessNoHosts")} ${tr("mcActiveStaging", [...(world.militaryAccess?.orders.values() ?? [])].filter((order) => order.nationId === a).length)}`;
    const requests = (world.alliedWarRequests?.requests ?? []).filter((request) => request.callerId === a || request.allyId === a).slice(-6).reverse();
    const missions = (world.volunteers?.missions ?? []).filter((mission) => mission.donorId === a || mission.recipientId === a).slice(-6).reverse();
    const field = allFieldUnits(world);
    const next = JSON.stringify([a, b, requests.map((request) => [request.id, request.status]), missions.map((mission) => [mission.id, mission.status, mission.returnedUnits, field.filter((unit) => unit.volunteerMissionId === mission.id).length])]);
    if (next !== contentKey) {
      contentKey = next;
      view("requests").innerHTML = requests.map((request) => `<article class="faction-entry"><strong>${esc(getNationName(world, request.callerId))} → ${esc(getNationName(world, request.allyId))} · ${statusLabel(request.status)}</strong><p class="society-note">${tr("mcRequestLine", esc(getNationName(world, request.enemyId)), request.defensive ? tr("mcDefensive") : tr("mcOffensive"))}</p>${request.status === "pending" ? `<div class="society-actions">${request.allyId === a ? `<button type="button" data-cooperation-action="accept-call" data-request-id="${request.id}">${tr("mcAccept")}</button><button type="button" data-cooperation-action="decline-call" data-request-id="${request.id}">${tr("mcDeclineReq")}</button>` : `<button type="button" data-cooperation-action="withdraw-call" data-request-id="${request.id}">${tr("mcWithdrawReq")}</button>`}</div>` : ""}</article>`).join("") || `<p class="society-note">${tr("mcNoCalls")}</p>`;
      view("volunteers").innerHTML = missions.map((mission) => `<article class="faction-entry"><strong>${esc(getNationName(world, mission.donorId))} → ${esc(getNationName(world, mission.recipientId))} · ${statusLabel(mission.status)}</strong><p class="society-note">${tr("mcMissionLine", mission.unitIds.length, field.filter((unit) => unit.volunteerMissionId === mission.id).length, mission.returnedUnits)}</p>${["active", "outbound"].includes(mission.status) ? `<button type="button" data-cooperation-action="${mission.donorId === a ? "recall" : "dismiss"}" data-mission-id="${mission.id}">${mission.donorId === a ? tr("mcRecall") : tr("mcDismiss")}</button>` : ""}</article>`).join("") || `<p class="society-note">${tr("mcNoMissions")}</p>`;
    }
    const enabled = getWarDeclarationMode(world) === "diplomacy" && a !== b;
    for (const button of root.querySelectorAll<HTMLButtonElement>("button[data-cooperation-action]")) button.disabled = !enabled ||
      (button.dataset.cooperationAction === "grant" && guests) || (button.dataset.cooperationAction === "request-access" && hosts) ||
      (button.dataset.cooperationAction === "revoke" && !guests) || (button.dataset.cooperationAction === "stage" && !hosts) ||
      (button.dataset.cooperationAction === "call" && !wars.length);
  };
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-cooperation-action]"); if (!button) return;
    event.stopPropagation(); const a = selected(), b = partner(), action = button.dataset.cooperationAction; let success = false;
    if (action === "grant") success = grantMilitaryAccess(world, a, b);
    if (action === "request-access") success = requestMilitaryAccess(world, a, b);
    if (action === "revoke") success = revokeMilitaryAccess(world, a, b);
    if (action === "stage") success = stageMilitaryUnits(world, a, b, Number(input("count").value)) > 0;
    if (action === "withdraw-visitors") success = withdrawMilitaryVisitors(world, a, b) > 0;
    if (action === "call") success = !!requestAlliedWarEntry(world, a, b, input("enemy").value as NationId);
    if (action === "accept-call" || action === "decline-call") success = respondToAlliedWarRequest(world, a, Number(button.dataset.requestId), action === "accept-call");
    if (action === "withdraw-call") success = withdrawAlliedWarRequest(world, a, Number(button.dataset.requestId));
    if (action === "volunteers") success = !!sendVolunteers(world, a, b, Number(input("count").value));
    if (action === "recall") success = recallVolunteers(world, a, Number(button.dataset.missionId));
    if (action === "dismiss") success = dismissVolunteers(world, a, Number(button.dataset.missionId));
    feedback(success ? tr("mcFbDone") : tr("mcFbRequirements"));
    update();
  });
  return { update };
}
