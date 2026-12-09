import { summarizeNavy } from "../render/naval-status";
import { getIdeologyName, getAffinityLabel } from "./ui-names";
import { DAYS_PER_SLOW_TICK, remainingDaysUntilSlowTick, slowTicksToDays } from "../sim/time";
import { getPlayerNation } from "../sim/player-nation";
import { getPrototypeMaterialRates } from "../sim/research-materials";
import { STRATEGIC_RESOURCES } from "../data/strategic-resources";
import { getCrisisDeploymentReadiness } from "../sim/crisis-deployment";
import { attachPeaceConferenceControls } from "./peace-conference-controls";
import { attachFoodControls } from "./food-controls";
import { attachTreasuryControls } from "./treasury-controls";
import { attachPoliticsControls } from "./politics-controls";
import { attachPeaceControls } from "./peace-controls";
import { getDesignTransportCapacity } from "../sim/unit-capabilities";
import { getIdeologicalAffinity } from "../sim/ideology-relations";
import { getPublicOutrage } from "../sim/persecution-reaction";
import { attachExileControls } from "./exile-controls";
import { attachMilitaryCooperationControls } from "./military-cooperation-controls";
import { attachMobilizationControls } from "./mobilization-controls";
import { attachTerritoryControls, districtName } from "./territory-controls";
import { attachRankingTab } from "./ranking-tab";
import { attachFactionControls } from "./faction-controls";
import { getNationName, getNationIdeology } from "../sim/nation-identity";
import { getMapView, setMapMode, selectMapNation } from "../render/map-view-state";
import type { NationId } from "../worldgen/nation";
import { getNationCharacter } from "../sim/nation-character";
import { breakTreaty, extendTruce, getTruceExtensionIssue, improveRelations, proposeTreaty, relationKey, TRUCE_EXTENSION } from "../sim/diplomacy";
import { openDiplomaticCrisis, respondToCrisis } from "../sim/diplomatic-crises";
import { findWar } from "../sim/war-state";
import { offerPeace } from "../sim/diplomatic-peace";
import { sendArmsAid } from "../sim/arms-aid";
import { refitUnit } from "../sim/equipment-development";
import { getTradeValue } from "../sim/market-prices";
import { proposeResourceTrade, type TradeResource } from "../sim/international-trade";
import { getNationalDesign, getResearchCost, getResearchPortfolio, getEquipmentResearchPriorities, getNationalResearchSummary, getResearchSpecialty, hasDoctrineAffinity, EQUIPMENT_FAMILIES, FAMILY_RESEARCH_BRANCHES, type EquipmentFamily, type ResearchPriority,
  type ResearchBranch, type ResearchPortfolio } from "../sim/research";
import { createSimulationSettings, getWarDeclarationMode } from "../sim/simulation-settings";
import { licenseTechnology } from "../sim/technology-exchange";
import { isNationActive, isNationPresent } from "../sim/nation-active";
import { getWarCampaign } from "../sim/war-campaign/state";
import { getCampaignModeName, getCampaignReasonName, getBranchName, getDoctrineName, getFamilyName, getResourceName, getTreatyName } from "./ui-names";
import { formatLocalizedDate, getUiLanguage, tr } from "./i18n";
import { translateEventMessage, translateSimText } from "./event-translation";
import type { SimClock } from "../sim/time";
import type { WorldState } from "../sim/world-state";

const RESEARCH_STATUS_KEYS = { researching: "rsResearching", "saving resources": "rsSaving", "capital isolated": "rsIsolated", complete: "rsComplete", paused: "rsPreparing", "government in exile": "rsExile" } as const;
const DESCRIPTION_KEYS = { Infantry: "descInfantry", Tank: "descTank", CombatShip: "descCombatShip", TransportShip: "descTransportShip" } as const;
const BRANCH_NAMES = new Proxy({} as Record<ResearchBranch, string>, { get: (_, branch: string) => getBranchName(branch) });
const RESOURCE_NAMES = new Proxy({} as Record<TradeResource, string>, { get: (_, resource: string) => getResourceName(resource) });
const EQUIPMENT_NAMES = new Proxy({} as Record<EquipmentFamily, string>, { get: (_, family: string) => getFamilyName(family) });
const PRIORITY_KEYS = { auto: "optAuto", paused: "optPaused", low: "optLow", normal: "optNormal", high: "optHigh" } as const;
const priorityLabel = (priority: ResearchPriority): string => tr(PRIORITY_KEYS[priority]);
const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

export function attachSocietyPanel(root: HTMLElement, world: WorldState, clock: SimClock): { update: () => void; openDiplomacy: () => void; openFactions: () => void; openNegotiations: () => void; setEmbedded: (host: HTMLElement | null) => void; close: () => void; toggle: () => void } {
  const wrapper = document.createElement("div"); wrapper.className = "society-ui";
  const branchOptions = FAMILY_RESEARCH_BRANCHES.Infantry.map((branch) => `<option value="${branch}">${BRANCH_NAMES[branch]}</option>`).join("");
  const familyOptions = EQUIPMENT_FAMILIES.map((family) => `<option value="${family}">${getFamilyName(family)}</option>`).join("");
  const resourceOptions = (["steel", "fuel", "weapons", "food", "cash", ...STRATEGIC_RESOURCES] as TradeResource[]).map((value) => `<option value="${value}">${getResourceName(value)}</option>`).join("");
  wrapper.innerHTML = `
    <section id="society-panel" class="society-panel" aria-label="${tr("socAria")}" hidden>
      <header><div><span class="society-eyebrow">${tr("socEyebrow")}</span><h1>${tr("socTitle")}</h1></div><button type="button" data-action="close" aria-label="${tr("socCloseAria")}">${tr("socClose")}</button></header>
      <details class="society-settings"><summary>${tr("socSettings")}</summary>
        <label><input type="checkbox" data-setting="diplomacyEnabled">${tr("setDiplomacy")}</label>
        <label><input type="checkbox" data-setting="legacyWarDeclarationsEnabled">${tr("setLegacy")}</label>
        <label><input type="checkbox" data-setting="mobilizationEnabled">${tr("setMobilization")}</label>
        <label><input type="checkbox" data-setting="researchEnabled">${tr("setResearch")}</label>
        <label><input type="checkbox" data-setting="armsAidEnabled">${tr("setArmsAid")}</label>
        <label><input type="checkbox" data-setting="tradeEnabled">${tr("setTrade")}</label>
        <label><input type="checkbox" data-setting="foodEnabled">${tr("setFood")}</label>
        <p data-view="mode"></p>
      </details>
      <div class="society-selectors"><label>${tr("selectedNation")}<select data-control="nation" aria-label="${tr("selectedNation")}"></select></label><label>${tr("diplomaticPartner")}<select data-control="partner" aria-label="${tr("diplomaticPartner")}"></select></label></div>
      <div class="society-country" data-view="country"></div><div data-exile-ui></div>
      <nav class="society-tabs" aria-label="${tr("infoViews")}"><button type="button" data-tab="diplomacy" aria-pressed="true">${tr("tabDiplomacy")}</button><button type="button" data-tab="politics" aria-pressed="false">${tr("tabPolitics")}</button><button type="button" data-tab="territory" aria-pressed="false">${tr("tabTerritory")}</button><button type="button" data-tab="military" aria-pressed="false">${tr("tabMilitary")}</button><button type="button" data-tab="food" aria-pressed="false">${tr("tabFood")}</button><button type="button" data-tab="treasury" aria-pressed="false">${tr("tabTreasury")}</button><button type="button" data-tab="research" aria-pressed="false">${tr("tabResearch")}</button><button type="button" data-tab="factions" aria-pressed="false">${tr("tabFactions")}</button><button type="button" data-tab="history" aria-pressed="false">${tr("tabHistory")}</button><button type="button" data-tab="rankings" aria-pressed="false">${tr("tabRankings")}</button></nav>
      <p class="society-feedback" role="status" aria-live="polite">${tr("socDefaultFeedback")}</p>
      <section data-pane="diplomacy"><p class="society-map-prompt">${tr("socSelectPartner")}</p>
        <div data-view="relation"></div><div data-view="truce-extension"></div>
        <div class="society-actions"><button type="button" data-action="improve" title="${tr("tipEnvoy")}">${tr("actEnvoy")}</button><button type="button" data-action="pact" title="${tr("tipPact")}">${tr("actPact")}</button><button type="button" data-action="trade-pact" title="${tr("tipTradePact")}">${tr("actTradePact")}</button><button type="button" data-action="alliance" title="${tr("tipAlliance")}">${tr("actAlliance")}</button></div>
        <label>${tr("aidEquipment")}<select data-control="aid-family" aria-label="${tr("aidEquipment")}">${familyOptions}</select></label><div class="society-actions"><button type="button" data-action="aid" title="${tr("tipAid")}">${tr("actAid")}</button><button type="button" data-action="peace" title="${tr("tipPeace")}">${tr("actPeace")}</button><button type="button" data-action="crisis" class="society-danger" title="${tr("tipUltimatum")}">${tr("actUltimatum")}</button></div>
        <div data-view="crisis"></div><div data-peace-ui></div><div data-peace-conference-ui></div>
        <details><summary>${tr("breakTreaty")}</summary><div class="society-actions"><button type="button" data-action="break-alliance">${tr("breakAlliance")}</button><button type="button" data-action="break-pact">${tr("breakPact")}</button><button type="button" data-action="break-trade">${tr("breakTrade")}</button></div></details>
        <div data-military-cooperation-ui></div>
        <h2>${tr("resourceExchange")}</h2><p class="society-note">${tr("exchangeNote")}</p>
        <div class="society-trade-form"><label>${tr("export")}<select data-control="export" aria-label="${tr("exportAria")}">${resourceOptions}</select></label><label>${tr("amount")}<input data-control="amount" aria-label="${tr("exportQtyAria")}" type="number" min="1" max="50" value="12" step="1"></label><label>${tr("import")}<select data-control="import" aria-label="${tr("importAria")}">${resourceOptions}</select></label><button type="button" data-action="exchange">${tr("proposeExchange")}</button></div><p class="society-note" data-view="exchange"></p><p class="society-note" data-view="materials"></p>
        <div data-view="shipments"></div><h2>${tr("relations")}</h2><div data-view="relations"></div>
      </section>
      <section data-pane="politics" hidden><div data-politics-ui></div></section>
      <section data-pane="territory" hidden><div data-territory-ui></div></section>
      <section data-pane="military" hidden><div data-mobilization-ui></div></section>
      <section data-pane="food" hidden><div data-food-ui></div></section>
      <section data-pane="treasury" hidden><div data-treasury-ui></div></section>
      <section data-pane="research" hidden>
        <p class="society-note">${tr("researchNote")}</p>
        <div class="research-programs" data-view="research-programs" aria-label="${tr("researchProgramsAria")}"></div>
        <div class="society-selectors"><label>${tr("equipmentProgram")}<select data-control="research-family" aria-label="${tr("equipmentProgramAria")}">${familyOptions}</select></label>
        <label>${tr("priority")}<select data-control="research-priority" aria-label="${tr("priorityAria")}"><option value="auto">${tr("optAuto")}</option><option value="paused">${tr("optPaused")}</option><option value="low">${tr("optLow")}</option><option value="normal">${tr("optNormal")}</option><option value="high">${tr("optHigh")}</option></select></label></div>
        <div class="society-selectors"><label>${tr("researchFocus")}<select data-control="focus" aria-label="${tr("researchFocus")}"><option value="auto">${tr("optAuto")}</option>${branchOptions}</select></label><label>${tr("researchBudget")}<select data-control="investment" aria-label="${tr("researchBudget")}"><option value="economy">${tr("budgetEconomy")}</option><option value="balanced">${tr("budgetBalanced")}</option><option value="ambitious">${tr("budgetAmbitious")}</option></select></label></div>
        <p class="society-note" data-view="research-status"></p><p class="society-note" data-view="research-specialty"></p><p class="society-note" data-view="prototype-materials"></p><div data-view="research"></div>
        <p class="society-note" data-view="program-description"></p><h2 data-view="design-title">${tr("latestDesign")}</h2><div class="society-design" data-view="design"></div><p class="society-note">${tr("designNote")}</p>
        <div class="society-actions"><button type="button" data-action="refit">${tr("actRefit")}</button></div>
        <h2>${tr("techLicensing")}</h2><div class="society-trade-form"><label>${tr("techToLicense")}<select data-control="license" aria-label="${tr("licensedTechAria")}">${branchOptions}</select></label><button type="button" data-action="license">${tr("actLicense")}</button></div><p class="society-note">${tr("licenseNote")}</p>
      </section>
      <section data-pane="factions" hidden><div data-faction-ui></div></section>
      <section data-pane="rankings" hidden><div data-ranking-ui></div></section>
      <section data-pane="history" hidden>
        <div class="society-selectors"><label>${tr("eventCategory")}<select data-control="event-category">
          <option value="">${tr("allCategories")}</option><option value="military">${tr("catMilitary")}</option>
          <option value="diplomacy">${tr("catDiplomacy")}</option><option value="politics">${tr("catPolitics")}</option>
          <option value="trade">${tr("catTrade")}</option><option value="aid">${tr("catAid")}</option><option value="research">${tr("catResearch")}</option>
        </select></label><label>${tr("countries")}<select data-control="event-nations">
          <option value="">${tr("allCountries")}</option><option value="selected">${tr("selectedCountry")}</option>
        </select></label></div>
        <div class="society-events" data-view="events"></div><p class="society-note">${tr("eventsNote")}</p></section>
    </section>`;
  root.appendChild(wrapper);
  const n = (id: NationId) => esc(getNationName(world, id));
  const panel = wrapper.querySelector<HTMLElement>("#society-panel")!;
  const view = (name: string) => wrapper.querySelector<HTMLElement>(`[data-view="${name}"]`)!;
  const control = (name: string) => wrapper.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-control="${name}"]`)!;
  const nationSelect = control("nation") as HTMLSelectElement, partnerSelect = control("partner") as HTMLSelectElement;
  const getActor = () => getPlayerNation(world)?.nationId ?? nationSelect.value as NationId;
  (control("import") as HTMLSelectElement).value = "weapons";
  const feedback = wrapper.querySelector<HTMLElement>(".society-feedback")!;
  const exileControls = attachExileControls(wrapper.querySelector<HTMLElement>("[data-exile-ui]")!, world, getActor, (id) => { selectMapNation(world, id); nationSelect.value = id; update(true); });
  const politics = attachPoliticsControls(wrapper.querySelector<HTMLElement>("[data-politics-ui]")!, world,
    getActor, () => partnerSelect.value as NationId,
    (message) => { feedback.textContent = translateSimText(message); update(true); });
  const food = attachFoodControls(wrapper.querySelector<HTMLElement>("[data-food-ui]")!, world,
    getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); });
  const treasury = attachTreasuryControls(wrapper.querySelector<HTMLElement>("[data-treasury-ui]")!, world,
    getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); });
  const rankingsPane = wrapper.querySelector<HTMLElement>("[data-pane=rankings]")!;
  const rankings = attachRankingTab(wrapper.querySelector<HTMLElement>("[data-ranking-ui]")!, world);
  const conference = attachPeaceConferenceControls(wrapper.querySelector<HTMLElement>("[data-peace-conference-ui]")!, world,
    getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); });
  const peaceControls = attachPeaceControls(wrapper.querySelector<HTMLElement>("[data-peace-ui]")!, world, getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); update(true); });
  const factions = attachFactionControls(wrapper.querySelector<HTMLElement>("[data-faction-ui]")!, world, getActor, (message) => { feedback.textContent = translateSimText(message); update(true); });
  const territories = attachTerritoryControls(wrapper.querySelector<HTMLElement>("[data-territory-ui]")!, world, getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); update(true); });
  const mobilizationControls = attachMobilizationControls(wrapper.querySelector<HTMLElement>("[data-mobilization-ui]")!, world, getActor, (message) => { feedback.textContent = translateSimText(message); update(true); });
  const militaryCooperation = attachMilitaryCooperationControls(wrapper.querySelector<HTMLElement>("[data-military-cooperation-ui]")!, world, getActor, () => partnerSelect.value as NationId, (message) => { feedback.textContent = translateSimText(message); update(true); });
  let visible = false, lastRender = -Infinity, cachedNationIds = "";
  let researchOptionFamily = "";
    let lastSelected: NationId | null = null, lastTarget: NationId | null = null;
  let embeddedHost: HTMLElement | null = null;
  const setVisible = (next: boolean) => {
    if (embeddedHost) return;
    visible = next; panel.hidden = !next;
    if (!next) territories.clearPreview();
    if (next) update(true);
  };
  const setText = (name: string, text: string) => { view(name).textContent = text; };

  const update = (force = false) => {
    if ((!visible && !embeddedHost) || (!force && performance.now() - lastRender < 750)) return;
    lastRender = performance.now();
    if (!rankingsPane.hidden) rankings(force);
    const active = world.nations.filter((nation) => isNationPresent(world, nation)), ids = active.map((nation) => `${n(nation.id)}:${nation.id}:${world.exileGovernments?.byNationId.get(nation.id)?.status ?? "home"}`).join("|");
    if (ids !== cachedNationIds) {
      const a = nationSelect.value, b = partnerSelect.value;
      const options = active.map((nation) => `<option value="${esc(nation.id)}">${n(nation.id)}${world.exileGovernments?.byNationId.get(nation.id)?.status === "exiled" ? tr("inExileSuffix") : ""}</option>`).join("");
      nationSelect.innerHTML = options; partnerSelect.innerHTML = options;
      nationSelect.value = active.some((nation) => nation.id === a) ? a : active[0]?.id ?? "";
      partnerSelect.value = active.some((nation) => nation.id === b && nation.id !== nationSelect.value) ? b : active.find((nation) => nation.id !== nationSelect.value)?.id ?? "";
      cachedNationIds = ids;
    }
    const map = getMapView(world);
    const playerId = getPlayerNation(world)?.nationId;
    const actor = playerId ?? (map.mode === "diplomacy" ? map.diplomaticFocusId : map.selectedNationId);
    nationSelect.disabled = !!playerId;
    if (playerId) nationSelect.value = playerId;
    if (actor !== lastSelected && active.some((nation) => nation.id === actor)) {
      nationSelect.value = actor!; lastSelected = actor;
    }
    if (embeddedHost) {
      partnerSelect.value = map.targetNationId ?? "";
    } else if (map.targetNationId !== lastTarget && active.some((nation) => nation.id === map.targetNationId)) {
      partnerSelect.value = map.targetNationId!; lastTarget = map.targetNationId;
    }
    if (!embeddedHost && nationSelect.value === partnerSelect.value) partnerSelect.value = active.find((nation) => nation.id !== nationSelect.value)?.id ?? "";
    if (!partnerSelect.value) partnerSelect.value = nationSelect.value;
    const a = getActor(), b = partnerSelect.value as NationId;
    const nation = active.find((item) => item.id === a);
    if (!nation) { setText("country", tr("noActiveNations")); return; }
    const settings = world.settings ?? createSimulationSettings({ diplomacyEnabled: false });
    for (const input of wrapper.querySelectorAll<HTMLInputElement>("[data-setting]")) {
      input.checked = settings[input.dataset.setting as keyof typeof settings];
      input.disabled = input.dataset.setting === "legacyWarDeclarationsEnabled" && settings.diplomacyEnabled;
    }
    const mode = getWarDeclarationMode(world);
    setText("mode", mode === "diplomacy" ? tr("modeDiplomacyOn") : mode === "legacy" ? tr("modeLegacyOn") : tr("modeNone"));
    const navy = summarizeNavy(world, a);
    const character = getNationCharacter(world, a), relation = world.diplomacy?.relations.get(relationKey(a, b));
    view("country").innerHTML = `<strong>${n(a)}</strong><span>${tr("countryLine", getDoctrineName(character.doctrine), esc(getIdeologyName(getNationIdeology(world, a))), Math.floor(world.diplomacy?.influenceByNationId.get(a) ?? 30))}</span><small>${tr("stockLine", Math.floor(nation.resources.steel), Math.floor(nation.resources.fuel), Math.floor(nation.resources.weapons))}</small>${campaignLine(world, a)}<small>${tr("warLine", Math.round(Math.min(1, Math.max(0, nation.warCooperation)) * 100), navy.combatShips, navy.transports)}</small>`;
    const treaties = relation?.treaties.filter((treaty) => treaty.expiresAtSlowTick > world.time.slowTick) ?? [];
    const outrage = Math.round(getPublicOutrage(world, a, b));
    const partnerOutrage = Math.round(getPublicOutrage(world, b, a));
    const diplomacyPane = wrapper.querySelector<HTMLElement>('[data-pane="diplomacy"]')!;
    diplomacyPane.classList.toggle("society-no-partner", !!embeddedHost && a === b);
    view("relation").innerHTML = `<h2>${tr("relationsHeading", n(b))}</h2><p class="society-note">${tr("ideologiesLine", esc(getIdeologyName(getNationIdeology(world, a))), esc(getIdeologyName(getNationIdeology(world, b))), getAffinityLabel(getIdeologicalAffinity(world, a, b)))}</p>${findWar(world.wars, a, b) ? `<p class="society-note">${tr("atWar")}</p>` : ""}${relation ? `<div class="society-metrics"><span>${tr("metricOpinion")} <b>${Math.round(relation.opinion)}</b></span><span>${tr("metricTrust")} <b>${Math.round(relation.trust)}</b></span><span>${tr("metricTension")} <b>${Math.round(relation.tension)}</b></span></div><p class="society-note">${treaties.map((treaty) => tr("daysRemaining", getTreatyName(treaty.type), remainingDaysUntilSlowTick(world.time.fastTick, treaty.expiresAtSlowTick))).join(" / ") || tr("noTreaties")}</p>` : `<p class="society-note">${tr("noRelationHistory")}</p>`}`;
    if (outrage || partnerOutrage) view("relation").insertAdjacentHTML("beforeend",
      `<p class="society-note">${tr("outrageLine", n(a), outrage, n(b), partnerOutrage)}</p>`);
    if (treaties.some((treaty) => treaty.type === "truce")) {
      const issue = getTruceExtensionIssue(world, a, b);
      view("truce-extension").innerHTML = `<div class="society-actions"><button type="button" data-action="extend-truce" ${issue ? "disabled" : ""}>${tr("extendTruce", slowTicksToDays(TRUCE_EXTENSION.durationSlowTicks), TRUCE_EXTENSION.cost)}</button></div>${issue ? `<p class="society-note">${esc(issue)}</p>` : ""}`;
    } else view("truce-extension").replaceChildren();
    const crisis = relation?.crisis;
    const staged = crisis ? getCrisisDeploymentReadiness(world, crisis.aggressorId, crisis.aggressorId === a ? b : a) : undefined;
    const deployment = staged === undefined ? "" : `<br>${tr("borderForce", Math.round(staged * 100))}`;
    view("crisis").innerHTML = crisis ? `<div class="society-crisis">${tr("ultimatumLine", n(crisis.aggressorId), n(crisis.aggressorId === a ? b : a))}${crisis.demand === "territory" ? `<br>${tr("demandsLine", (crisis.regionIds ?? []).map(districtName).join(", "))}` : ""}<br>${tr("deadlineLine", remainingDaysUntilSlowTick(world.time.fastTick, crisis.deadlineSlowTick))}${deployment}${crisis.aggressorId !== a ? `<div class="society-actions"><button type="button" data-action="negotiate">${tr("actNegotiate")}</button><button type="button" data-action="concede">${crisis.demand === "territory" ? tr("actAcceptTerritory") : tr("actConcede")}</button><button type="button" data-action="reject">${tr("actReject")}</button></div>` : ""}</div>` : "";
    const offered = control("export").value as TradeResource, requested = control("import").value as TradeResource;
    const amount = Number(control("amount").value);
    setText("materials", STRATEGIC_RESOURCES.filter((resource) => nation?.resources[resource] !== undefined)
      .map((resource) => `${RESOURCE_NAMES[resource]}: ${Math.floor(nation!.resources[resource] ?? 0)}`).join(" · "));
    setText("exchange", tr("exchangeLine", Number.isFinite(amount) ? amount : 0, RESOURCE_NAMES[offered], (Number.isFinite(amount) ? amount * getTradeValue(world, offered) / getTradeValue(world, requested) : 0).toFixed(1), RESOURCE_NAMES[requested]));
    const trades = (world.internationalTrade?.deals ?? []).filter((deal) => deal.sellerId === a || deal.buyerId === a).slice(-4);
    const aid = (world.armsAid?.shipments ?? []).filter((shipment) => shipment.donorId === a || shipment.recipientId === a).slice(-3);
    const statusName = { "in-transit": tr("statusInTransit"), delivered: tr("statusDelivered"), returned: tr("statusReturned") };
    view("shipments").innerHTML = `<h2>${tr("tradeAidHeading")}</h2>${trades.map((deal) => `<p class="society-note">${n(deal.sellerId)} ↔ ${n(deal.buyerId)}：${RESOURCE_NAMES[deal.offeredResource]} ${deal.offeredAmount.toFixed(1)} / ${deal.humanitarian ? tr("grainRelief") : `${RESOURCE_NAMES[deal.requestedResource]} ${deal.requestedAmount.toFixed(1)}`} · ${statusName[deal.status]}${deal.status === "in-transit" ? tr("remainingDaysParen", remainingDaysUntilSlowTick(world.time.fastTick, deal.arrivesAtSlowTick)) : ""}</p>`).join("")}${aid.map((shipment) => `<p class="society-note">${n(shipment.donorId)} → ${n(shipment.recipientId)}：${tr("resWeapons")} ${shipment.weapons} · ${statusName[shipment.status]}</p>`).join("")}${trades.length + aid.length === 0 ? `<p class="society-note">${tr("noShipments")}</p>` : ""}`;
    view("relations").innerHTML = `<table><thead><tr><th>${tr("thPartner")}</th><th>${tr("thOpinion")}</th><th>${tr("thTreaties")}</th></tr></thead><tbody>${active.filter((item) => item.id !== a).map((other) => {
      const item = world.diplomacy?.relations.get(relationKey(a, other.id));
      return `<tr><td><button type="button" data-action="partner" data-partner="${esc(other.id)}">${n(other.id)}</button></td><td>${item ? Math.round(item.opinion) : tr("noContact")}</td><td>${item?.treaties.filter((treaty) => treaty.expiresAtSlowTick > world.time.slowTick).map((treaty) => getTreatyName(treaty.type)).join(" / ") || "—"}</td></tr>`;
    }).join("")}</tbody></table>`;
    const family = control("research-family").value as EquipmentFamily;
    const portfolio = getResearchPortfolio(world, a, family), national = getResearchPortfolio(world, a);
    const prototypeMaterials = nation ? getPrototypeMaterialRates(nation.resources, family) : [];
    setText("prototype-materials", [tr("perSciencePoint"),
      ...prototypeMaterials.map(([resource, rate]) => tr("inStock", rate, RESOURCE_NAMES[resource], (nation?.resources[resource] ?? 0).toFixed(1)))].join(" · "));
    if (researchOptionFamily !== family) {
      const options = FAMILY_RESEARCH_BRANCHES[family].map((branch) => `<option value="${branch}">${BRANCH_NAMES[branch]}</option>`).join("");
      control("focus").innerHTML = `<option value="auto">${tr("optAuto")}</option>${options}`;
      control("license").innerHTML = options; researchOptionFamily = family;
    }
    if (document.activeElement !== control("focus")) control("focus").value = portfolio.focus;
    if (document.activeElement !== control("investment")) control("investment").value = national.investment;
    if (document.activeElement !== control("research-priority")) control("research-priority").value = portfolio.priority ?? "auto";
    const summary = getNationalResearchSummary(world, a), weights = getEquipmentResearchPriorities(world, a);
    const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0);
    view("research-programs").innerHTML = EQUIPMENT_FAMILIES.map((type) => {
      const program = getResearchPortfolio(world, a, type), share = totalWeight ? (weights[type] / totalWeight * 100).toFixed(1) : "0.0";
      return `<button type="button" data-research-family="${type}" aria-pressed="${type === family}"><strong>${EQUIPMENT_NAMES[type]}</strong><span>${priorityLabel(program.priority ?? "auto")} · ${tr("allocationLine", share)}</span><small>${tr("programLine", program.completedProjects, program.lastScience.toFixed(2))}</small></button>`;
    }).join("");
    setText("research-status", tr("researchStatusLine", settings.researchEnabled ? tr(RESEARCH_STATUS_KEYS[portfolio.status]) : tr("researchPausedStatus"), EQUIPMENT_NAMES[family], BRANCH_NAMES[portfolio.focus === "auto" ? portfolio.primaryBranch : portfolio.focus], DAYS_PER_SLOW_TICK, portfolio.lastScience.toFixed(2), summary.lastScience.toFixed(2), summary.completedProjects));
    const specialty = getResearchSpecialty(world, a);
    setText("research-specialty", specialty ? tr("researchSpecialtyLine", BRANCH_NAMES[specialty.branch], EQUIPMENT_NAMES[specialty.family], specialty.level) : tr("researchNoSpecialty"));
    view("research").innerHTML = FAMILY_RESEARCH_BRANCHES[family].map((branch) => {
      const cost = getResearchCost(portfolio, branch), percent = Math.min(100, portfolio.progress[branch] / cost * 100);
      return `<div class="society-research-row"><span>${BRANCH_NAMES[branch]}${hasDoctrineAffinity(world, a, branch) ? `<abbr title="${tr("doctrineAffinityHint")}"> ★</abbr>` : ""}</span><b>Lv.${portfolio.levels[branch]}</b><progress aria-label="${tr("researchProgressAria", BRANCH_NAMES[branch])}" max="100" value="${percent}"></progress><small>${Math.floor(percent)}%</small></div>`;
    }).join("");
    setText("program-description", tr(DESCRIPTION_KEYS[family]));
    if (!panel.querySelector<HTMLElement>('[data-pane="politics"]')?.hidden) politics.update(nation);
    if (!panel.querySelector<HTMLElement>('[data-pane="food"]')?.hidden) food.update(nation);
    if (!panel.querySelector<HTMLElement>('[data-pane="treasury"]')?.hidden) treasury.update(nation);
    peaceControls.update();
    conference.update();
    exileControls.update();
    factions.update();
    territories.update();
    mobilizationControls.update();
    militaryCooperation.update();
    const design = getNationalDesign(world, a, family);
    setText("design-title", tr("designTitle", EQUIPMENT_NAMES[family], design.generation));
    const stats: [string, string][] = [[tr("statReliability"), `×${design.reliability.toFixed(2)}`], [tr("statWeaponsRequired"), `×${design.weaponCost.toFixed(2)}`], [tr("statRecovery"), `×${design.recovery.toFixed(2)}`]];
    if (family !== "TransportShip") stats.unshift([tr("statFirepower"), `×${design.firepower.toFixed(2)}`]);
    if (family === "Infantry") stats.push([tr("statHandling"), `×${(design.handling ?? 1).toFixed(2)}`]);
    else stats.push([tr("statProtection"), `×${(design.armor ?? 1).toFixed(2)}`], [tr("statSpeed"), `×${(design.mobility ?? 1).toFixed(2)}`], [tr("statFuelUse"), `×${design.fuelUse.toFixed(2)}`]);
    if (family === "TransportShip") stats.push([tr("statCargo"), tr("unitsSuffix", getDesignTransportCapacity(design))]);
    view("design").innerHTML = stats.map(([label, value]) => `<span>${label}<strong>${value}</strong></span>`).join("");
    const category = control("event-category").value;
    const selectedOnly = control("event-nations").value === "selected";
    const events = (world.events ?? []).filter((event) =>
      (!category || event.category === category) && (!selectedOnly || event.nationIds.includes(a)));
    view("events").innerHTML = events.slice(-40).reverse().map((event) => `<article class="society-event"><time>${formatLocalizedDate(getUiLanguage(), event.tick)}</time><span>${esc(translateEventMessage(getUiLanguage(), event.message))}</span></article>`).join("") || `<p class="society-note">${tr("noEvents")}</p>`;
    for (const button of panel.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
      const action = button.dataset.action;
      if (["improve", "pact", "trade-pact", "alliance", "aid", "peace", "crisis", "negotiate", "concede", "reject", "break-alliance", "break-pact", "break-trade", "exchange", "license"].includes(action ?? "")) {
        button.disabled = mode !== "diplomacy" || a === b || !active.some((item) => item.id === b) ||
          (action === "aid" && !settings.armsAidEnabled) || (action === "exchange" && !settings.tradeEnabled) ||
          (action === "license" && !settings.researchEnabled) ||
          (["aid", "peace", "crisis", "negotiate", "concede", "reject", "exchange", "license"].includes(action ?? "") &&
            (!isNationActive(nation) || !active.some((item) => item.id === b && isNationActive(item))));
      }
      if (action === "refit") button.disabled = !settings.researchEnabled || !isNationActive(nation);
    }
  };

  wrapper.addEventListener("change", (event) => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.setting) {
      world.settings ??= createSimulationSettings();
      world.settings[target.dataset.setting as keyof typeof world.settings] = target.checked;
      feedback.textContent = tr("fbSettings");
    } else if (["focus", "investment", "research-priority"].includes(target.dataset.control ?? "")) {
      const portfolio = getResearchPortfolio(world, getActor(), control("research-family").value as EquipmentFamily);
      if (target.dataset.control === "focus") portfolio.focus = target.value as ResearchPortfolio["focus"];
      else if (target.dataset.control === "research-priority") portfolio.priority = target.value as ResearchPriority;
      else getResearchPortfolio(world, getActor()).investment = target.value as ResearchPortfolio["investment"];
      feedback.textContent = tr("fbResearchPolicy");
    } else if (target.dataset.control === "nation") {
      selectMapNation(world, nationSelect.value as NationId);
      if (nationSelect.value === partnerSelect.value) partnerSelect.value = world.nations.find((nation) => isNationActive(nation) && nation.id !== nationSelect.value)?.id ?? "";
    }
    update(true);
  });
  wrapper.addEventListener("input", (event) => { if ((event.target as HTMLElement).dataset.control === "amount") update(true); });
  wrapper.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.researchFamily) { control("research-family").value = button.dataset.researchFamily; update(true); return; }
    if (button.dataset.tab) {
      if (button.dataset.tab !== "territory") territories.clearPreview();
      if (button.dataset.tab === "factions") setMapMode(world, "factions");
      for (const pane of wrapper.querySelectorAll<HTMLElement>("[data-pane]")) pane.hidden = pane.dataset.pane !== button.dataset.tab;
      for (const tab of wrapper.querySelectorAll<HTMLElement>("[data-tab]")) tab.setAttribute("aria-pressed", String(tab === button));
      update(true); return;
    }
    const action = button.dataset.action;
    if (action === "toggle" || action === "close") { setVisible(action === "toggle" ? !visible : false); return; }
    if (action === "pause") { clock.paused = !clock.paused; update(true); return; }
    if (action === "partner") {
      const partner = button.dataset.partner as NationId;
      if (embeddedHost) selectMapNation(world, partner);
      else partnerSelect.value = partner;
      update(true); return;
    }
    const a = getActor(), b = partnerSelect.value as NationId;
    let success = false;
    if (action === "improve") success = improveRelations(world, a, b);
    else if (action === "pact") success = proposeTreaty(world, a, b, "non-aggression");
    else if (action === "trade-pact") success = proposeTreaty(world, a, b, "trade");
    else if (action === "alliance") success = proposeTreaty(world, a, b, "alliance");
    else if (action === "aid") success = sendArmsAid(world, a, b, 20, control("aid-family").value as EquipmentFamily);
    else if (action === "peace") success = offerPeace(world, a, b);
    else if (action === "extend-truce") success = extendTruce(world, a, b);
    else if (action === "crisis") success = openDiplomaticCrisis(world, a, b);
    else if (action === "negotiate" || action === "concede" || action === "reject") success = respondToCrisis(world, a, b, action);
    else if (action === "break-alliance") success = breakTreaty(world, a, b, "alliance");
    else if (action === "break-pact") success = breakTreaty(world, a, b, "non-aggression");
    else if (action === "break-trade") success = breakTreaty(world, a, b, "trade");
    else if (action === "exchange") {
      const offered = control("export").value as TradeResource, requested = control("import").value as TradeResource, amount = Number(control("amount").value);
      success = proposeResourceTrade(world, a, b, offered, amount, requested, amount * getTradeValue(world, offered) / getTradeValue(world, requested));
    } else if (action === "license") success = licenseTechnology(world, a, b, control("license").value as ResearchBranch, control("research-family").value as EquipmentFamily);
    else if (action === "refit") {
      let count = 0;
      for (const unit of world.units.filter((item) => item.nationId === a && item.type === control("research-family").value)) if (count < 2 && refitUnit(world, unit.id)) count += 1;
      success = count > 0;
    }
    if (action === "peace" && success) { feedback.textContent = findWar(world.wars, a, b) ? tr("fbWhitePeace") : tr("fbPeaceSigned"); update(true); return; }
    feedback.textContent = success ? tr("fbActionDone") :
      tr("fbRequirements");
    update(true);
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape" && visible && !embeddedHost) { setVisible(false); return; }
    if (event.repeat || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea,button")))) return;
    if (event.code === "KeyI") { event.preventDefault(); setVisible(!visible); }
    if (event.code === "KeyP") { event.preventDefault(); clock.paused = !clock.paused; update(true); }

  });
  const openPane = (name: string) => {
    setVisible(true);
    for (const pane of wrapper.querySelectorAll<HTMLElement>("[data-pane]")) pane.hidden = pane.dataset.pane !== name;
    for (const tab of wrapper.querySelectorAll<HTMLElement>("[data-tab]")) tab.setAttribute("aria-pressed", String(tab.dataset.tab === name));
    update(true);
  };
  const tabNames = (): Record<string, string> => ({
    diplomacy: tr("tabDiplomacyEmbedded"), politics: tr("tabPolitics"), territory: tr("tabTerritoryEmbedded"), military: tr("tabMilitary"),
    food: tr("tabFood"), treasury: tr("tabTreasury"), research: tr("tabResearch"), factions: tr("tabFactions"), history: tr("tabHistoryEmbedded"), rankings: tr("tabRankings"),
  });
  const tabButtons = [...wrapper.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const originalTabNames = tabButtons.map((button) => button.textContent);
  const setEmbedded = (host: HTMLElement | null) => {
    if (embeddedHost === host) return;
    embeddedHost = host;
    tabButtons.forEach((button, index) => {
      button.textContent = host ? tabNames()[button.dataset.tab!] : originalTabNames[index];
    });
    panel.classList.toggle("society-embedded", !!host);
    wrapper.classList.toggle("society-docked", !!host);
    (host ?? root).append(wrapper);
    visible = false;
    panel.hidden = !host;
    if (host) {
      feedback.textContent = "";
      openPane("research");
    } else {
      territories.clearPreview();
    }
  };
  const openNegotiations = () => {
    openPane("diplomacy");
    const negotiation = panel.querySelector<HTMLDetailsElement>("[data-peace-panel]");
    if (negotiation) {
      negotiation.open = true;
      negotiation.scrollIntoView({ block: "start" });
    }
  };
  return { update: () => update(), openNegotiations, openDiplomacy: () => openPane("diplomacy"), openFactions: () => openPane("factions"), setEmbedded, close: () => setVisible(false), toggle: () => setVisible(!visible) };
}

/** One line explaining the nation's current war-campaign stance, or nothing when it has none. */
function campaignLine(world: WorldState, nationId: NationId): string {
  const campaign = getWarCampaign(world, nationId);
  if (!campaign) return "";
  const reason = getCampaignReasonName(campaign.basis ?? campaign.reason);
  return `<small>${tr("campaignLine", getCampaignModeName(campaign.mode), reason)}</small>`;
}
