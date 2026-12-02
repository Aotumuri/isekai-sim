import { tr } from "./i18n";
import { translateSimText } from "./event-translation";
import { getResourceName } from "./ui-names";
import { DEFAULT_TRUCE_DAYS, EXTENDED_PEACE_DAYS, MAX_TRUCE_DAYS } from "../sim/diplomatic-time";
import { DAYS_PER_YEAR, slowTicksToDays, remainingDaysUntilSlowTick } from "../sim/time";
import { getManualGovernmentId } from "../sim/player-nation";
import { REPARATION_INTERVAL, REPARATION_RESOURCES, type ResourceReparation } from "../sim/resource-reparations";
import { getSeparatePeaceIssue } from "../sim/separate-peace";
import { estimateAnnexationResistance } from "../sim/annexation";
import { planPuppetPartition, type PuppetPartition } from "../sim/puppet-partition";
import { getPuppetTermsIssue, getSubjectOverlord, releaseSubjectGovernment } from "../sim/subject-governments";
import { getWholeProvinces } from "../sim/peace-borders";
import type { NationId } from "../worldgen/nation";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { CAMPAIGN_URGENCY_DAYS, getCampaignDeadlineDays } from "../sim/campaign-deadline";
import { getWarFatigue } from "../sim/diplomatic-peace";
import { findWar, getWarCasualties } from "../sim/war-state";
import { getNationName } from "../sim/nation-identity";
import { getMesoById, getOwnerByMesoId } from "../sim/world-cache";
import { getWarDeclarationMode, hasPoliticalTurbulence } from "../sim/simulation-settings";
import { getSubjectIntegrationIssue, integrateSubjectGovernment, setGovernancePolicy } from "../sim/territorial-governance";
import { getDomesticUnrest } from "../sim/domestic-unrest";
import { getMapView } from "../render/map-view-state";
import { districtName } from "./territory-controls";
import { getWarNegotiation, getWarAdvantage, getWarTrend, isFightOnGovernment, getPeaceTermsIssue, assessPeaceOffer, proposePeaceTerms, acceptPeaceOffer, type PeaceTerms, type PeaceOffer } from "../sim/war-negotiations";
const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
export function attachPeaceControls(root: HTMLElement, world: WorldState, selected: () => NationId, partner: () => NationId,
  feedback: (message: string) => void): { update: () => void } {
  root.innerHTML = `<details open data-peace-panel><summary>${tr("pePanel")}</summary><p class="society-note" data-peace-view="outlook"></p>
    <p class="society-note" data-peace-view="deliveries"></p><div data-peace-view="subject"></div><div class="peace-offers" data-peace-view="offers"></div><div data-peace-editor>
    <label><input type="checkbox" data-peace-control="automatic" checked> ${tr("peAuto")}</label>
    <p class="society-note">${tr("peNote1")}</p>
    <div class="society-selectors"><label>${tr("peDemandProv")}<select multiple size="4" data-peace-control="demand" aria-label="${tr("peDemandProv")}"></select></label><label>${tr("peOfferProv")}<select multiple size="4" data-peace-control="offer" aria-label="${tr("peOfferProv")}"></select></label></div>
    <div class="society-selectors"><label>${tr("peDemandWeapons")}<input type="number" min="0" max="100" step="1" value="0" data-peace-control="demand-weapons" aria-label="${tr("peDemandWeapons")}"></label><label>${tr("peOfferWeapons")}<input type="number" min="0" max="100" step="1" value="0" data-peace-control="offer-weapons" aria-label="${tr("peOfferWeapons")}"></label></div>
    <div class="society-selectors"><label>${tr("peReparations")}<select data-peace-control="reparation-resource"><option value="">${tr("peNoneOpt")}</option>${REPARATION_RESOURCES.map((resource) => `<option value="${resource}">${getResourceName(resource)}</option>`).join("")}</select></label><label>${tr("peUnitsPer", slowTicksToDays(REPARATION_INTERVAL))}<input type="number" min="1" max="10" step="1" value="3" data-peace-control="reparation-amount"></label></div>
    <label><input type="checkbox" data-peace-control="puppet"> ${tr("pePuppet")}</label>
    <label><input type="checkbox" data-peace-control="partition"> ${tr("pePartition")}</label>
    ${hasPoliticalTurbulence(world) ? `<label><input type="checkbox" data-peace-control="local-subject"> ${tr("peLocalSubject")}</label>` : ""}
    <p class="society-note" data-peace-view="puppet"></p>
    <p class="society-note" data-peace-view="governance"></p>
    <label>${tr("peTruce")}<select data-peace-control="truce" aria-label="${tr("peTruce")}">${[DEFAULT_TRUCE_DAYS, EXTENDED_PEACE_DAYS, MAX_TRUCE_DAYS].map((days) => `<option value="${days}">${tr("peYears", days / DAYS_PER_YEAR)}</option>`).join("")}</select></label>
    <p class="society-note" data-peace-view="preview"></p><div class="society-actions"><button type="button" data-peace-action="propose">${tr("peBtnPropose")}</button><button type="button" data-peace-action="accept">${tr("peBtnAccept")}</button><button type="button" data-peace-action="map">${tr("peBtnMap")}</button></div>
    <p class="society-note">${tr("peNote2")}</p></div></details>`;
  const control = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-peace-control="${name}"]`)!;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-peace-view="${name}"]`)!;
  const editor = root.querySelector<HTMLElement>("[data-peace-editor]")!;
  let key = "", revision = -1, dirty = false;
  const parcels = new Map<string, MesoRegionId[]>();
  const values = (name: string) => [...(control(name) as HTMLSelectElement).selectedOptions].flatMap((option) => parcels.get(option.value) ?? []);
  const describeDeposits = (ids: MesoRegionId[]) => {
    const regions = getMesoById(world);
    const counts = new Map<string, number>();
    for (const id of ids) {
      const resource = regions.get(id)?.resource;
      if (resource) counts.set(resource, (counts.get(resource) ?? 0) + 1);
    }
    return [...counts].map(([resource, count]) => `${count} ${getResourceName(resource)}`).join(", ");
  };
  const describe = (ids: MesoRegionId[]) => {
    const owner = getOwnerByMesoId(world).get(ids[0]);
    const provinces = owner ? getWholeProvinces(world, owner, ids) : null;
    return (provinces ? provinces.map((macro) => tr("peProvince", macro.id.replace("macro-", "")))
      : ids.map(districtName)).map(esc).join(", ") || tr("peNoTerritory");
  };
  let partitionKey = "", cachedPartition: PuppetPartition | undefined;
  const read = (): PeaceTerms => {
    const demandedRegionIds = values("demand");
    const split = (control("partition") as HTMLInputElement).checked;
    if (split) {
      const next = JSON.stringify([selected(), partner(), world.territoryVersion, world.occupation.version, world.wars.length, demandedRegionIds]);
      if (next !== partitionKey) {
        cachedPartition = planPuppetPartition(world, selected(), partner(), demandedRegionIds);
        partitionKey = next;
      }
    }
    const resource = control("reparation-resource").value as ResourceReparation["resource"];
    return { demandedRegionIds, resourceReparation: resource ? { resource, amount: Number(control("reparation-amount").value) } : undefined, offeredRegionIds: values("offer"), demandedWeapons: Number(control("demand-weapons").value),
      offeredWeapons: Number(control("offer-weapons").value), truceDays: Number(control("truce").value),
      puppetTarget: split || (control("puppet") as HTMLInputElement).checked || undefined,
      localSubject: root.querySelector<HTMLInputElement>('[data-peace-control="local-subject"]')?.checked || undefined,
      partition: split ? cachedPartition ?? { capitalId: "" as MesoRegionId, districtIds: [] } : undefined };
  };
  const summary = (offer: PeaceOffer) => `<article class="peace-offer"><strong>${tr("peConditions", esc(getNationName(world, offer.proposerId)))}</strong><p>${tr("peDemands", describe(offer.terms.demandedRegionIds), offer.terms.demandedWeapons)}${offer.terms.resourceReparation
    ? ` · ${tr("peReparLine", offer.terms.resourceReparation.amount, esc(getResourceName(offer.terms.resourceReparation.resource)), slowTicksToDays(REPARATION_INTERVAL))}` : ""}</p><p>${tr("peOffers", describe(offer.terms.offeredRegionIds), offer.terms.offeredWeapons)}</p>${offer.terms.partition ? `<p><strong>${tr("peTwoPuppets")}</strong> · ${tr("pePartLine", esc(districtName(offer.terms.partition.capitalId)), offer.terms.partition.districtIds.length)}</p>` : offer.terms.puppetTarget ? `<p><strong>${tr("pePuppet")}</strong></p>` : offer.terms.localSubject ? `<p><strong>${tr("peLocalSubjectShort")}</strong></p>` : ""}<small>${tr("peTruceLine", offer.terms.truceDays, offer.source === "opening" ? tr("peSrcOpening") : offer.source === "manual" ? tr("peSrcManual") : tr("peSrcGov"))}</small></article>`;
  const update = () => {
    const a = selected(), b = partner(), war = findWar(world.wars, a, b);
    const enabled = !!war && (war.cause === "player-declaration" || getWarDeclarationMode(world) === "diplomacy");
    editor.hidden = !enabled;
    const delivery = (world.resourceReparations ?? []).find((term) =>
      (term.payerId === a && term.recipientId === b) || (term.payerId === b && term.recipientId === a));
    const nextDelivery = delivery && delivery.nextPaymentAt < delivery.expiresAt
      ? tr("peNextDelivery", remainingDaysUntilSlowTick(world.time.fastTick, delivery.nextPaymentAt)) : "";
    const lastDelivery = delivery?.lastPayment
      ? ` ${tr("peLastDelivery", delivery.lastPayment.paid.toFixed(1), delivery.amount, getResourceName(delivery.resource))}` : "";
    view("deliveries").textContent = delivery
      ? `${tr("peOwes", getNationName(world, delivery.payerId), delivery.amount, getResourceName(delivery.resource), slowTicksToDays(REPARATION_INTERVAL))} ${nextDelivery}${lastDelivery}` : "";
    const ownOverlord = getSubjectOverlord(world, a);
    const partnerOverlord = getSubjectOverlord(world, b);
    const subjectPolicy = world.nations.find((nation) => nation.id === b)?.governance;
    const integrationIssue = partnerOverlord === a ? getSubjectIntegrationIssue(world, a, b) : undefined;
    const describeSubject = (id: NationId, overlord: NationId | undefined) => overlord
      ? `<p>${tr("peSubjectLine", `<strong>${esc(getNationName(world, id))}</strong>`, esc(getNationName(world, overlord)), Math.round(world.nations.find((nation) => nation.id === id)?.subjectGovernment?.autonomy ?? 0))}</p>`
      : "";
    view("subject").innerHTML = describeSubject(a, ownOverlord) + (a !== b ? describeSubject(b, partnerOverlord) : "") +
      (partnerOverlord === a ? `<button type="button" data-peace-action="release">${tr("peRelease")}</button>` : "") +
      (partnerOverlord === a && hasPoliticalTurbulence(world) ? `<p>${tr("peSubAdmin", subjectPolicy?.policy === "assimilation" ? tr("poAdmCommon") : subjectPolicy?.policy === "autonomy" ? tr("poAdmAutonomy") : tr("poAdmCentral"), Math.round(subjectPolicy?.stability ?? 100), Math.round((subjectPolicy?.alignment ?? 0) * 100))}</p>
        <div class="society-actions"><button type="button" data-peace-action="subject-assimilation">${tr("peSubCommon")}</button><button type="button" data-peace-action="subject-autonomy">${tr("peSubAutonomy")}</button>
        <button type="button" data-peace-action="integrate" ${integrationIssue ? "disabled" : ""}>${tr("peSubIntegrate")}</button></div>
        ${integrationIssue ? `<p class="society-note">${esc(translateSimText(integrationIssue))}</p>` : ""}` : "");
    if (!enabled || !war) {
      const signed = [...(world.warNegotiations?.settlements ?? [])].reverse().find((item) =>
        (item.a === a && item.b === b) || (item.a === b && item.b === a));
      view("outlook").textContent = signed ? tr("peSigned", signed.terms.truceDays, Math.round(getDomesticUnrest(world, a).pressure), world.wars.some((item) => item.nationAId === a || item.nationBId === a) ? tr("peOtherWars") : tr("peRecover")) : getWarDeclarationMode(world) !== "diplomacy" ? tr("peEnableDiplo") : tr("peSelectWar");
      view("offers").innerHTML = signed ? summary({ proposerId: signed.proposerId, terms: signed.terms, source: "manual", revisedAtSlowTick: signed.atSlowTick, revision: 0 }) : "";
      key = ""; return;
    }
    const negotiation = getWarNegotiation(world, war), own = negotiation.offers.get(a)!, opponent = negotiation.offers.get(b)!;
    const unrest = getDomesticUnrest(world, a), advantage = getWarAdvantage(world, a, b);
    const trend = getWarTrend(negotiation, a), deadline = getCampaignDeadlineDays(world, a, b);
    const position = advantage > 0.15 ? tr("peFavorable") : advantage < -0.15 ? tr("peUnfavorable") : tr("peBalanced");
    const direction = trend > 0.08 ? tr("peImproving") : trend < -0.08 ? tr("peDeteriorating") : tr("peSteady");
    const window = deadline <= CAMPAIGN_URGENCY_DAYS ? ` · ${tr("peWindow", Math.ceil(deadline))}` : "";
    view("outlook").textContent = `${tr("peOutlook", position, direction)}${window} · ${tr("peOutlook2", Math.round(unrest.pressure), Math.round(getWarFatigue(world, a, b)), Math.round(getWarCasualties(war, a)).toLocaleString())} ${isFightOnGovernment(world, a) ? tr("peFightOn") : tr("peCompromise")}`;
    const incoming = assessPeaceOffer(world, a, b, opponent.terms);
    view("offers").innerHTML = summary(own) + summary(opponent) + `<p class="society-note peace-assessment">${tr("peAssessment", esc(translateSimText(incoming.reason)))}</p>`;
    const automatic = control("automatic") as HTMLInputElement;
    automatic.disabled = getManualGovernmentId(world) === a;
    automatic.checked = !automatic.disabled && (negotiation.automatic.get(a) ?? true);
    const next = `${negotiation.key}:${a}:${world.territoryVersion}`;
    if (next !== key) {
      parcels.clear();
      const regions = getMesoById(world);
      const options = (id: NationId, existing: MesoRegionId[]) => {
        const current = new Set(existing);
        const output: string[] = [];
        for (const macro of world.macroRegions.filter((item) => item.nationId === id && item.mesoRegionIds.length)) {
          parcels.set(macro.id, macro.mesoRegionIds);
          const capital = macro.mesoRegionIds.some((regionId) => regions.get(regionId)?.building === "capital");
          const deposits = describeDeposits(macro.mesoRegionIds);
          output.push(`<option value="${esc(macro.id)}">${tr("peProvinceOpt", esc(macro.id.replace("macro-", "")), macro.mesoRegionIds.length)}${capital ? ` · ${tr("peCapital")}` : ""}${deposits ? ` · ${esc(deposits)}` : ""}</option>`);
          if (!macro.mesoRegionIds.every((regionId) => current.has(regionId))) {
            for (const regionId of macro.mesoRegionIds.filter((item) => current.has(item))) {
              parcels.set(regionId, [regionId]);
              output.push(`<option value="${esc(regionId)}">${esc(districtName(regionId))} · ${tr("peExisting")}</option>`);
            }
          }
        }
        return output.join("");
      };
      control("demand").innerHTML = options(b, own.terms.demandedRegionIds);
      control("offer").innerHTML = options(a, own.terms.offeredRegionIds); key = next; revision = -1; dirty = false;
    }
    if (!dirty && revision !== own.revision) {
      for (const [name, ids] of [["demand", own.terms.demandedRegionIds], ["offer", own.terms.offeredRegionIds]] as const)
        for (const option of (control(name) as HTMLSelectElement).options) option.selected = (parcels.get(option.value) ?? []).every((id) => ids.includes(id));
      control("demand-weapons").value = String(own.terms.demandedWeapons); control("offer-weapons").value = String(own.terms.offeredWeapons);
      control("reparation-resource").value = own.terms.resourceReparation?.resource ?? "";
      control("reparation-amount").value = String(own.terms.resourceReparation?.amount ?? 3);
      control("truce").value = String(own.terms.truceDays);
      (control("puppet") as HTMLInputElement).checked = !!own.terms.puppetTarget && !own.terms.partition;
      (control("partition") as HTMLInputElement).checked = !!own.terms.partition;
      if (hasPoliticalTurbulence(world)) (control("local-subject") as HTMLInputElement).checked = !!own.terms.localSubject;
      revision = own.revision;
    }
    const puppetIssue = getPuppetTermsIssue(world, a, b);
    const puppet = control("puppet") as HTMLInputElement;
    puppet.disabled = !puppet.checked && !!puppetIssue;
    const partition = control("partition") as HTMLInputElement;
    partition.disabled = !partition.checked && !!puppetIssue;
    view("puppet").textContent = puppetIssue ? translateSimText(puppetIssue) : tr("pePuppetNote");
    const terms = read(), issue = getPeaceTermsIssue(world, a, b, terms), assessment = assessPeaceOffer(world, b, a, terms);
    const regions = getMesoById(world);
    const districts = terms.demandedRegionIds;
    const ports = districts.filter((id) => regions.get(id)?.building === "port").length;
    const deposits = describeDeposits(districts);
    const losses = districts.map((id) => estimateAnnexationResistance(world, a, id));
    const average = losses.reduce((sum, value) => sum + value, 0) / Math.max(1, losses.length);
    view("governance").textContent = [
      districts.length ? terms.localSubject ? tr("peLocalNote") :
        tr("peAnnex", ports, deposits || tr("peNoDeposits"), Math.round(average * 100)) : "",
      terms.partition?.districtIds.length ? tr("peNewPuppet", terms.partition.districtIds.length, districtName(terms.partition.capitalId)) : "",
      terms.puppetTarget ? tr("peSubjectsNote") : "",
    ].filter(Boolean).join(" ");
    const separateIssue = getSeparatePeaceIssue(world, a, b);
    view("preview").textContent = separateIssue ? translateSimText(separateIssue) : (issue ? tr("peCannotPublish", translateSimText(issue)) : tr("peExpected", assessment.accepts ? tr("peAcceptable") : tr("peRefusal"), translateSimText(assessment.reason)));
    root.querySelector<HTMLButtonElement>('[data-peace-action="propose"]')!.disabled = !!issue;
    const accept = root.querySelector<HTMLButtonElement>('[data-peace-action="accept"]')!;
    accept.disabled = !!separateIssue || !!getPeaceTermsIssue(world, b, a, opponent.terms); accept.dataset.peaceRevision = String(opponent.revision);
  };
  root.addEventListener("input", (event) => { if ((event.target as HTMLElement).dataset.peaceControl !== "automatic") { dirty = true; update(); } });
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.peaceControl === "automatic") {
      const war = findWar(world.wars, selected(), partner()); if (war && getManualGovernmentId(world) !== selected()) getWarNegotiation(world, war).automatic.set(selected(), input.checked);
    } else dirty = true;
    update();
  });
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-peace-action]"); if (!button) return;
    event.stopPropagation(); const a = selected(), b = partner();
    if (button.dataset.peaceAction === "map") { const map = getMapView(world), terms = read(); map.territoryPreviewIds = [...terms.demandedRegionIds, ...terms.offeredRegionIds, ...(terms.partition?.districtIds ?? [])]; map.revision++; return; }
    if (button.dataset.peaceAction === "release") {
      const released = releaseSubjectGovernment(world, a, b);
      feedback(released ? tr("peReleased") : tr("peNotSubject"));
      update();
      return;
    }
    if (button.dataset.peaceAction === "subject-assimilation" || button.dataset.peaceAction === "subject-autonomy" || button.dataset.peaceAction === "integrate") {
      const action = button.dataset.peaceAction;
      const success = action === "integrate" ? integrateSubjectGovernment(world, a, b) :
        getSubjectOverlord(world, b) === a && setGovernancePolicy(world, a, b, action === "subject-assimilation" ? "assimilation" : "autonomy");
      feedback(success ? action === "integrate" ? tr("peIntegrated") : tr("peSubPolicy") : tr("peSubNo"));
      update();
      return;
    }
    let success = false;
    if (button.dataset.peaceAction === "propose") { success = proposePeaceTerms(world, a, b, read()); if (success) dirty = false; }
    if (button.dataset.peaceAction === "accept") success = acceptPeaceOffer(world, a, b, Number(button.dataset.peaceRevision));
    if (success && button.dataset.peaceAction === "accept" && getSubjectOverlord(world, a) === b) {
      feedback(tr("peNowSubject", getNationName(world, a), getNationName(world, b)));
      update();
      return;
    }
    feedback(success ? button.dataset.peaceAction === "accept" ? tr("peSignedOk") : tr("pePublished") : tr("peInvalid")); update();
  });
  return { update };
}
