import { tr } from "./i18n";
import { translateSimText } from "./event-translation";
import { getAffinityLabel, getIdeologyName } from "./ui-names";
import { getRelation, getInfluence } from "../sim/diplomacy";
import { isNationActive } from "../sim/nation-active";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { createFaction, getNationFaction, joinFaction, leaveFaction, setNationIdeology, getFactionCohesion, getFactionAdmissionIssue, transferFactionLeadership, expelFactionMember, type WarObligation } from "../sim/factions";
import { createIdeology, getIdeologies, getNationIdeology, getNationName } from "../sim/nation-identity";
import { getWarDeclarationMode } from "../sim/simulation-settings";
const esc = (text: unknown) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

const obligationLabel = (value: WarObligation): string => tr(value === "mandatory" ? "faMandatory" : value === "voluntary" ? "faVoluntary" : "faNoPart");

export function attachFactionControls(root: HTMLElement, world: WorldState, selected: () => NationId,
  feedback: (message: string) => void): { update: () => void } {
  root.innerHTML = `<h2>${tr("faTitle")}</h2><p class="society-note">${tr("faNote1")}</p>
    <label>${tr("faNational")}<select data-faction-control="national-ideology" aria-label="${tr("faNational")}"></select></label>
    <div data-faction-view="membership"></div>
    <h2>${tr("faCreate")}</h2><label>${tr("faName")}<input type="text" data-faction-control="name" aria-label="${tr("faName")}" maxlength="60" placeholder="${tr("faAutoName")}"></label>
    <p class="society-note">${tr("faNote2")}</p><fieldset class="faction-ideologies"><legend>${tr("faEligible")}</legend><div data-faction-view="ideologies"></div></fieldset>
    <div class="society-selectors"><label>${tr("faDefense")}<select data-faction-control="defense" aria-label="${tr("faDefense")}"><option value="mandatory">${tr("faMandatory")}</option><option value="voluntary">${tr("faVoluntary")}</option><option value="none">${tr("faNoPart")}</option></select></label>
    <label>${tr("faOffense")}<select data-faction-control="offense" aria-label="${tr("faOffense")}"><option value="none">${tr("faNoPart")}</option><option value="voluntary">${tr("faVoluntary")}</option><option value="mandatory">${tr("faMandatory")}</option></select></label></div>
    <label><input type="checkbox" data-faction-control="personality" checked> ${tr("faPersonality")}</label>
    <label><input type="checkbox" data-faction-control="joint-peace"> ${tr("faJointPeace")}</label>
    <p class="society-note">${tr("faNote3")}</p>
    <div class="society-actions"><button type="button" data-faction-action="create">${tr("faFound")}</button><button type="button" data-faction-action="leave">${tr("faLeave")}</button></div>
    <h2>${tr("faDirectory")}</h2><div data-faction-view="directory"></div>
    <h2>${tr("faDefine")}</h2><div class="society-trade-form"><label>${tr("faIdeoName")}<input type="text" data-faction-control="custom-name" aria-label="${tr("faIdeoName")}" maxlength="40" placeholder="${tr("faIdeoEx")}"></label><button type="button" data-faction-action="ideology">${tr("faAddIdeo")}</button></div>`;
  const input = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-faction-control="${name}"]`)!;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-faction-view="${name}"]`)!;
  let registryKey = "", draftIdentity = "";
  const update = () => {
    const nationId = selected(); if (!world.nations.some((nation) => nation.id === nationId)) return;
    const ideology = getNationIdeology(world, nationId), identity = `${nationId}:${ideology.id}`;
    const ideologies = getIdeologies(world), next = ideologies.map((item) => item.id).join("|");
    if (registryKey !== next || draftIdentity !== identity) {
      const old = new Set([...root.querySelectorAll<HTMLInputElement>("[data-eligible]:checked")].map((item) => item.value));
      input("national-ideology").innerHTML = ideologies.map((item) => `<option value="${esc(item.id)}">${esc(getIdeologyName(item))}</option>`).join("");
      view("ideologies").innerHTML = ideologies.map((item) => `<label><input type="checkbox" data-eligible value="${esc(item.id)}" ${(draftIdentity === identity ? old.has(item.id) : item.id === ideology.id) ? "checked" : ""}> ${esc(getIdeologyName(item))}</label>`).join("");
      registryKey = next; draftIdentity = identity;
    }
    if (document.activeElement !== input("national-ideology")) input("national-ideology").value = getNationIdeology(world, nationId).id;
    const faction = getNationFaction(world, nationId), mode = getWarDeclarationMode(world) === "diplomacy";
    const leadershipReady = (id: NationId) => {
      const relation = getRelation(world, nationId, id);
      return mode && getInfluence(world, nationId) >= 10 && relation.opinion >= 25 && relation.trust >= 55 &&
        world.nations.some((nation) => nation.id === id && isNationActive(nation));
    };
    const canExpel = mode && getInfluence(world, nationId) >= 10 && !faction?.memberIds.some((id) =>
      world.exileGovernments?.byNationId.get(id)?.status === "exiled" || world.wars.some((war) => war.nationAId === id || war.nationBId === id));
    view("membership").innerHTML = faction ? `<div class="society-country"><strong>${esc(faction.name)}</strong><small>${tr("faLeader", esc(getNationName(world, faction.leaderId)))}<br>${faction.memberIds.map((id) => esc(getNationName(world, id)) + (world.exileGovernments?.byNationId.get(id)?.status === "exiled" ? ` ${tr("faExile")}` : "")).join(" · ")}<br>${tr("faObligations", obligationLabel(faction.charter.defensiveObligation), obligationLabel(faction.charter.offensiveObligation))} · ${faction.charter.jointPeaceOnly ? tr("faJointReq") : tr("faSeparateOk")}</small>${faction.leaderId === nationId ? `<p class="society-note">${tr("faAuthority")}</p>${faction.memberIds.filter((id) => id !== nationId).map((id) => `<div class="society-actions"><button type="button" data-faction-action="leadership" data-member-id="${esc(id)}" ${leadershipReady(id) ? "" : "disabled"} title="${tr("faHandTip")}">${tr("faHand", esc(getNationName(world, id)))}</button><button type="button" data-faction-action="expel" data-member-id="${esc(id)}" ${canExpel ? "" : "disabled"} title="${tr("faExpelTip")}">${tr("faExpel", esc(getNationName(world, id)))}</button></div>`).join("")}` : `<p class="society-note">${tr("faOnlyLeader")}</p>`}</div>` : `<p class="society-note">${tr("faNonAligned")}</p>`;
    view("directory").innerHTML = (world.factions?.factions ?? []).map((item) => {
      const cohesion = getFactionCohesion(world, item), issue = getFactionAdmissionIssue(world, nationId, item);
      return `<article class="faction-entry"><strong>${esc(item.name)}</strong><p>${tr("faLeader", esc(getNationName(world, item.leaderId)))}</p><p>${item.memberIds.map((id) => esc(getNationName(world, id)) + (world.exileGovernments?.byNationId.get(id)?.status === "exiled" ? ` ${tr("faExile")}` : "")).join(" · ")}</p><p class="society-note">${item.charter.allowedIdeologyIds.map((id) => esc((() => { const found = ideologies.find((ideology) => ideology.id === id); return found ? getIdeologyName(found) : id; })())).join(" / ")}<br>${tr("faDirObl", obligationLabel(item.charter.defensiveObligation), obligationLabel(item.charter.offensiveObligation), item.charter.considerPersonality ? tr("faYes") : tr("faNo"))}<br>${item.memberIds.length < 2 ? tr("faFounding") : tr("faInternal", getAffinityLabel(cohesion.affinity), Math.round(cohesion.opinion), Math.round(cohesion.trust))}</p>${!faction && issue ? `<p class="society-note">${esc(translateSimText(issue))}</p>` : ""}<button type="button" data-faction-action="join" data-faction-id="${esc(item.id)}" ${issue || !mode ? "disabled" : ""}>${tr("faJoin")}</button></article>`; }).join("") || `<p class="society-note">${tr("faNone")}</p>`;
    (root.querySelector('[data-faction-action="create"]') as HTMLButtonElement).disabled = !!faction || !mode;
    (root.querySelector('[data-faction-action="leave"]') as HTMLButtonElement).disabled = !faction || !mode;
  };
  root.addEventListener("change", (event) => {
    const target = event.target as HTMLSelectElement;
    if (target.dataset.factionControl !== "national-ideology") return;
    const success = setNationIdeology(world, selected(), target.value);
    feedback(success ? tr("faIdeoOk") : tr("faIdeoNo")); update();
  });
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-faction-action]"); if (!button) return;
    event.stopPropagation(); let success = false;
    if (button.dataset.factionAction === "create") success = !!createFaction(world, selected(), {
      allowedIdeologyIds: [...root.querySelectorAll<HTMLInputElement>("[data-eligible]:checked")].map((item) => item.value),
      defensiveObligation: input("defense").value as WarObligation, offensiveObligation: input("offense").value as WarObligation,
      considerPersonality: (input("personality") as HTMLInputElement).checked,
      jointPeaceOnly: (input("joint-peace") as HTMLInputElement).checked,
    }, input("name").value);
    if (button.dataset.factionAction === "leave") success = leaveFaction(world, selected());
    if (button.dataset.factionAction === "join") success = joinFaction(world, selected(), button.dataset.factionId!);
    if (button.dataset.factionAction === "leadership") success = transferFactionLeadership(world, selected(), button.dataset.memberId as NationId);
    if (button.dataset.factionAction === "expel") success = expelFactionMember(world, selected(), button.dataset.memberId as NationId);
    if (button.dataset.factionAction === "ideology") success = !!createIdeology(world, input("custom-name").value);
    feedback(success ? tr("faOk") : tr("faFail")); update();
  });
  return { update };
}
