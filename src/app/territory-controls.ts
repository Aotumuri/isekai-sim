import { CRISIS_TRUCE_SLOW_TICKS } from "../sim/diplomatic-time";
import { remainingDaysUntilSlowTick, slowTicksToDays } from "../sim/time";
import { isStrategicResource } from "../data/strategic-resources";
import { getPeaceBorderIssue } from "../sim/peace-borders";
import type { NationId } from "../worldgen/nation";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { getForeignClaims, getTerritorialClaim } from "../sim/territorial-claims";
import { getNationName } from "../sim/nation-identity";
import { openDiplomaticCrisis, respondToCrisis, betrayTerritorialSettlement } from "../sim/diplomatic-crises";
import { getRelation } from "../sim/diplomacy";
import { getTerritorialDeals, proposeTerritorialExchange, respondToTerritorialOffer, withdrawTerritorialOffer, territorialValue } from "../sim/territorial-deals";
import { constructPort, getPortConstructionIssue, PORT_CONSTRUCTION_COST } from "../sim/port-construction";
import { splitProvince } from "../sim/territory-transfer";
import { getWarDeclarationMode } from "../sim/simulation-settings";
import { formatTerritorialClaimObjective } from "../render/territorial-claim-summary";
import { tr } from "./i18n";
import { translateSimText } from "./event-translation";
import { getResourceName } from "./ui-names";
import { getMapView } from "../render/map-view-state";

const OFFER_STATUS_KEYS = { pending: "teSt_pending", accepted: "teSt_accepted", rejected: "teSt_rejected", withdrawn: "teSt_withdrawn", expired: "teSt_expired", stale: "teSt_stale" } as const;
const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
export function districtName(id: MesoRegionId): string { return tr("teDistrict", id.replace("meso-", "")); }
export function attachTerritoryControls(root: HTMLElement, world: WorldState, selected: () => NationId, partner: () => NationId,
  feedback: (message: string) => void): { update: () => void; clearPreview: () => void } {
  root.innerHTML = `<h2>${tr("teClaimsTitle")}</h2><p class="society-note">${tr("teClaimsNote")}</p><div data-territory-view="claims"></div>
    <section data-territory-view="claim-objective" hidden><h3>${tr("teObjective")}</h3><ul class="society-note"></ul></section>
    <h2>${tr("teSettleTitle")}</h2><details class="society-note" open><summary>${tr("teHowToTitle")}</summary><p>${tr("teHowTo")}</p></details><p class="society-note">${tr("teSettleNote")}</p>
    <div class="territory-parcels"><section><h3>${tr("teOffered")}</h3><div data-territory-view="offered"></div></section><section><h3>${tr("teRequested")}</h3><div data-territory-view="requested"></div></section></div>
    <p class="society-note" data-territory-view="valuation"></p>
    <div class="society-actions"><button type="button" data-territory-action="exchange">${tr("teBtnExchange")}</button><button type="button" data-territory-action="ultimatum" class="society-danger">${tr("teBtnUltimatum")}</button><button type="button" data-territory-action="split">${tr("teBtnSplit")}</button><button type="button" data-territory-action="clear">${tr("teBtnClear")}</button></div>
    <p class="society-note">${tr("teUltNote")}</p>
    <h2>${tr("tePortTitle")}</h2><p class="society-note" data-territory-view="port"></p>
    <button type="button" data-territory-action="build-port">${tr("tePortBtn", PORT_CONSTRUCTION_COST.steel, PORT_CONSTRUCTION_COST.fuel)}</button>
    <div data-territory-view="crisis"></div><h2>${tr("teOffersTitle")}</h2><p class="society-note">${tr("teOffersNote")}</p><div data-territory-view="offers"></div>`;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-territory-view="${name}"]`)!;
  const picked = (side: string): MesoRegionId[] => [...root.querySelectorAll<HTMLInputElement>(`input[data-parcel-side="${side}"]:checked`)].map((input) => input.value as MesoRegionId);
  const clearPreview = () => {
    for (const input of root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) input.checked = false;
    const map = getMapView(world);
    if (map.territoryPreviewIds?.length) { map.territoryPreviewIds = []; map.revision++; }
  };
  const preview = () => { const map = getMapView(world); map.territoryPreviewIds = [...picked("offered"), ...picked("requested")]; map.revision++; };
  let listKey = "", detailKey = "";
  const update = () => {
    const a = selected(), b = partner(); if (!a || !b) return;
    const nextKey = `${a}:${b}:${world.territoryVersion}:${world.buildingVersion}`;
    if (nextKey !== listKey) {
      listKey = nextKey; clearPreview();
      for (const [side, owner] of [["offered", a], ["requested", b]] as const) {
        view(side).innerHTML = world.macroRegions.filter((macro) => macro.nationId === owner).map((macro, index) => `<details class="territory-province"><summary>${tr("teProvince", index + 1, macro.mesoRegionIds.length)}</summary><label><input type="checkbox" data-province-side="${side}" data-province-id="${esc(macro.id)}"> ${tr("teSelectProvince", index + 1)}</label>${macro.mesoRegionIds.map((id) => {
          const region = world.mesoRegions.find((item) => item.id === id);
          const features = [region?.resource === "fuel" || region?.resource === "steel" || isStrategicResource(region?.resource) ? getResourceName(region.resource) : "", region?.building ?? ""].filter(Boolean).join(" · ");
          return `<label><input type="checkbox" data-parcel-side="${side}" data-province="${esc(macro.id)}" value="${esc(id)}"> ${districtName(id)}${features ? ` · ${features}` : ""}</label>`;
        }).join("")}</details>`).join("");
      }
    }
    const offers = getTerritorialDeals(world).offers.filter((offer) => offer.proposerId === a || offer.targetId === a).slice(-8).reverse();
    const claims = getForeignClaims(world, a, b), relation = getRelation(world, a, b), crisis = relation.crisis;
    const objectiveLines = formatTerritorialClaimObjective(world, relation, districtName);
    const detail = JSON.stringify([a, b, world.time.slowTick, world.territoryVersion, picked("offered"), picked("requested"),
      offers.map((offer) => [offer.id, offer.status]), crisis, objectiveLines]);
    if (detail === detailKey) return; detailKey = detail;
    view("claims").innerHTML = `<p class="society-note">${tr("teClaimsAgainst", esc(getNationName(world, b)), claims.length)}</p>${claims.slice(0, 10).map((claim) => `<p class="society-note"><button type="button" data-territory-action="select-claim" data-region-id="${esc(claim.regionId)}">${tr("teSelectDistrict", districtName(claim.regionId))}</button> · ${tr("teClaimLine", Math.round(claim.strength), slowTicksToDays(claim.heldTicks))}</p>`).join("") || `<p class="society-note">${tr("teNoClaims")}</p>`}`;
    const objectiveView = view("claim-objective");
    objectiveView.hidden = objectiveLines.length === 0;
    objectiveView.querySelector("ul")!.replaceChildren(...objectiveLines.map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    }));
    const offered = picked("offered"), requested = picked("requested");
    view("valuation").textContent = tr("teValuation", offered.length, requested.length, territorialValue(world, b, offered).toFixed(0), territorialValue(world, b, requested).toFixed(0), requested.map((id) => `${districtName(id)} ${Math.round(getTerritorialClaim(world, a, id))}`).join(", ") || tr("teNone"));
    const portIssue = offered.length === 1
      ? getPortConstructionIssue(world, a, offered[0])
      : tr("tePortSelect");
    view("port").textContent = portIssue ? translateSimText(portIssue) : tr("tePortOk", districtName(offered[0]));
    view("crisis").innerHTML = crisis?.demand === "territory" ? `<h3>${tr("teCrisisTitle")}</h3><p>${tr("teCrisisLine", esc(getNationName(world, crisis.aggressorId)), (crisis.regionIds ?? []).map(districtName).join(", "), remainingDaysUntilSlowTick(world.time.fastTick, crisis.deadlineSlowTick))}</p>${crisis.aggressorId !== a ? `<div class="society-actions"><button type="button" data-territory-action="concede">${tr("teAccept")}</button><button type="button" data-territory-action="negotiate">${tr("teNegotiate")}</button><button type="button" data-territory-action="reject">${tr("teReject")}</button></div>` : ""}` : relation.territorialSettlement && world.time.slowTick - relation.territorialSettlement.atSlowTick < CRISIS_TRUCE_SLOW_TICKS && relation.treaties.some((treaty) => treaty.type === "truce" && treaty.expiresAtSlowTick === relation.territorialSettlement!.atSlowTick + CRISIS_TRUCE_SLOW_TICKS && treaty.expiresAtSlowTick > world.time.slowTick) ? `<p class="society-note">${tr("teTruceNote")}</p><button type="button" class="society-danger" data-territory-action="betray">${tr("teBetray")}</button>` : "";
    view("offers").innerHTML = offers.map((offer) => `<article class="faction-entry"><strong>${esc(getNationName(world, offer.proposerId))} → ${esc(getNationName(world, offer.targetId))} · ${tr(OFFER_STATUS_KEYS[offer.status])}</strong><p class="society-note">${tr("teOffers", offer.offered.map(districtName).join(", ") || tr("teNothing"))}<br>${tr("teRequests", offer.requested.map(districtName).join(", ") || tr("teNothing"))}</p>${offer.status === "pending" ? `<div class="society-actions">${offer.targetId === a ? `<button type="button" data-territory-action="accept" data-offer-id="${offer.id}">${tr("teAcceptEx")}</button><button type="button" data-territory-action="decline" data-offer-id="${offer.id}">${tr("teDeclineEx")}</button>` : `<button type="button" data-territory-action="withdraw" data-offer-id="${offer.id}">${tr("teWithdraw")}</button>`}</div>` : ""}</article>`).join("") || `<p class="society-note">${tr("teNoOffers")}</p>`;
    for (const button of root.querySelectorAll<HTMLButtonElement>("button[data-territory-action]")) button.disabled =
      button.dataset.territoryAction === "build-port" ? portIssue !== null :
        !["clear", "split", "select-claim"].includes(button.dataset.territoryAction!) && (getWarDeclarationMode(world) !== "diplomacy" || a === b);
  };
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.provinceSide) for (const parcel of root.querySelectorAll<HTMLInputElement>("input[data-parcel-side]")) {
      if (parcel.dataset.parcelSide === input.dataset.provinceSide && parcel.dataset.province === input.dataset.provinceId) parcel.checked = input.checked;
    }
    preview(); update();
  });
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-territory-action]"); if (!button) return;
    event.stopPropagation(); const a = selected(), b = partner(), action = button.dataset.territoryAction;
    let success = false;
    if (action === "select-claim") {
      const input = [...root.querySelectorAll<HTMLInputElement>('input[data-parcel-side="requested"]')].find((item) => item.value === button.dataset.regionId);
      if (input) { input.checked = true; const group = input.closest("details"); if (group) group.open = true; preview(); update(); }
      return;
    }
    if (action === "clear") {
      for (const input of root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) input.checked = false;
      preview(); update(); return;
    }
    if (action === "build-port") {
      const ids = picked("offered");
      success = ids.length === 1 && constructPort(world, a, ids[0]);
      feedback(success ? tr("tePortBuilt", districtName(ids[0])) : tr("tePortFail"));
      update();
      return;
    }
    if (action === "exchange" || action === "ultimatum") {
      const offered = picked("offered"), requested = picked("requested");
      if (action === "ultimatum" && !requested.length) {
        feedback(tr("teSelectPartner"));
        return;
      }
      const issue = getPeaceBorderIssue(world, [
        ...(action === "exchange" && offered.length ? [{ from: a, to: b, regionIds: offered }] : []),
        ...(requested.length ? [{ from: b, to: a, regionIds: requested }] : []),
      ]);
      if (issue) { feedback(translateSimText(issue)); return; }
    }
    if (action === "exchange") success = !!proposeTerritorialExchange(world, a, b, picked("offered"), picked("requested"));
    if (action === "ultimatum") success = openDiplomaticCrisis(world, a, b, picked("requested"));
    if (action === "split") {
      const ids = picked("offered"), macro = world.macroRegions.find((item) => item.nationId === a && ids.length && ids.every((id) => item.mesoRegionIds.includes(id)));
      success = !!macro && splitProvince(world, a, macro.id, ids);
    }
    if (action === "concede" || action === "negotiate" || action === "reject") success = respondToCrisis(world, a, b, action);
    if (action === "betray") success = betrayTerritorialSettlement(world, a, b);
    if (action === "accept" || action === "decline") success = respondToTerritorialOffer(world, a, Number(button.dataset.offerId), action === "accept");
    if (action === "withdraw") success = withdrawTerritorialOffer(world, a, Number(button.dataset.offerId));
    feedback(success ? tr("teDone") : tr("teCannot"));
    update();
  });
  return { update, clearPreview };
}
