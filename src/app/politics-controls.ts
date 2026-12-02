import { tr, type MessageKey } from "./i18n";
import { translateSimText } from "./event-translation";
import { getDoctrineName, getIdeologyName } from "./ui-names";
import { foreignBackingLabel, regionalNegotiationLabel } from "../render/political-negotiation-labels";
import { getOwnerByMesoId } from "../sim/world-cache";
import { remainingDaysUntilSlowTick, slowTicksToDays } from "../sim/time";
import { endDisplacementOrder, getPersecutionTargets, startDisplacementOrder } from "../sim/forced-displacement";
import { POPULATION_DIMENSIONS, POPULATION_GROUPS } from "../sim/regional-population";
import { getRecognizedFaith, identityGroupName, type IdentityGroup } from "../sim/identity-policy";
import { getRegionalIdentityGrievance, grievanceLevel } from "../sim/identity-grievances";
import { getSubjectOverlord } from "../sim/subject-governments";
import { districtName } from "./territory-controls";
import { populationPolicyTitle } from "../sim/population-politics";
import { getPoliticalCampaignIssue, launchPoliticalCampaign, POLITICAL_CAMPAIGN_COST } from "../sim/political-influence";
import type { NationId } from "../worldgen/nation";
import { getNationCharacter } from "../sim/nation-character";
import { getIdeologies, getNationName } from "../sim/nation-identity";
import type { NationRuntime } from "../sim/nation-runtime";
import { getNationalPolitics } from "../sim/politics";
import { endReligiousBan, getReligiousBan, startReligiousBan } from "../sim/religious-persecution";
import { getWarDeclarationMode, hasPoliticalTurbulence } from "../sim/simulation-settings";
import { setGovernancePolicy, type GovernancePolicy } from "../sim/territorial-governance";
import { renderFaithCulture } from "./faith-culture-nation";
import { getGovernorates } from "../sim/governorates";
import { renderColonySections } from "./colony-controls";
import { getGovernmentForm, type GovernmentForm } from "../sim/government-forms";
import { getWeatherYear } from "../sim/harvest-weather";
import type { WorldState } from "../sim/world-state";

const HEAD_KEYS: Readonly<Record<GovernmentForm, MessageKey>> = { kingdom: "poHeadKingdom", empire: "poHeadEmpire", republic: "poHeadRepublic", theocracy: "poHeadTheocracy", federation: "poHeadFederation" };
const FORM_KEYS: Readonly<Record<GovernmentForm, MessageKey>> = { kingdom: "poFormKingdom", empire: "poFormEmpire", republic: "poFormRepublic", theocracy: "poFormTheocracy", federation: "poFormFederation" };

const esc = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

const DIMENSION_LABELS = { get ancestry() { return tr("poAncestry"); }, get culture() { return tr("poCulture"); }, get faith() { return tr("poFaith"); } };
const ADMINISTRATION_LABELS = { get centralized() { return tr("poAdmCentral"); }, get autonomy() { return tr("poAdmAutonomy"); }, get assimilation() { return tr("poAdmCommon"); } };
const percent = (share: number) => Math.round(share * 100);

function renderGovernorates(world: WorldState, nation: NationRuntime): string {
  const governorates = getGovernorates(world, nation.id);
  if (!governorates.length) return "";
  return `<h2>${tr("poGovernorates")}</h2><ul>${governorates.map((governorate) =>
    `<li>${esc(governorate.name)} · ${tr("poGovernor")} ${esc(governorate.governor)} · ${tr("poGovernorateLine", governorate.regionIds.length, Math.round(governorate.loyalty), Math.round(governorate.autonomy))}</li>`).join("")}</ul>`;
}

function renderIdentityGovernment(world: WorldState, nation: NationRuntime): string {
  const government = nation.identityGovernment;
  if (!government) return "";
  const state = nation.identityStability;
  const id = state?.mostAffected;
  const district = id && getRegionalIdentityGrievance(world, id, nation.id);
  const recognition = POPULATION_DIMENSIONS.map((dimension) => {
    const name = identityGroupName(dimension, government.favored[dimension]);
    const exceptions = Object.entries(government.treatments[dimension]).map(([id, treatment]) =>
      `${identityGroupName(dimension, id as IdentityGroup<typeof dimension>)} (${treatment})`);
    return `<p><strong>${DIMENSION_LABELS[dimension]}</strong> · ${name}${dimension === "faith" && getRecognizedFaith(nation) !== undefined ? " (state religion)" : ""}
      ${exceptions.length ? `<br><span class="society-note">${exceptions.join(" · ")}</span>` : ""}</p>`;
  }).join("");
  const recent = government.decisions.slice(-3).reverse().map(({ day, dimension, group, action, reason }) =>
    `<li>Day ${day} · ${DIMENSION_LABELS[dimension]} · ${identityGroupName(dimension, group as IdentityGroup<typeof dimension>)} · ${action}. ${esc(translateSimText(reason))}</li>`).join("");
  return `<h2>Government identity and group policies</h2>${recognition}
    <p class="society-note">Groups without a listed policy are tolerated, subject to active religious bans.</p>
    ${state ? `<p>Institutional legitimacy ${Math.round(state.legitimacy)}/100 · Regional grievance ${percent(state.grievance)}/100 · Demand for local autonomy ${percent(state.autonomyDemand)}/100</p>` : ""}
    ${id && district ? `<p class="society-note">Most affected: ${esc(districtName(id))} · Grievance ${percent(grievanceLevel(district))}/100 ·
      ${district.exclusion > 0.01 ? `Main group affected: ${POPULATION_GROUPS[district.dimension][district.group]} (${DIMENSION_LABELS[district.dimension].toLowerCase()}).` : "Past grievances persist."}
      ${district.autonomyLoss > 0 ? "Recent loss of autonomy." : ""} ${district.hardship > 0.05 ? "Food shortage intensifies grievances." : ""}</p>` : ""}
    ${recent ? `<h3>Recent decisions</h3><ul>${recent}</ul>` : ""}`;
}

function renderRegionalNegotiations(world: WorldState, nation: NationRuntime): string {
  if (!world.regionalNegotiations?.size) return "";
  const owners = getOwnerByMesoId(world);
  const local = [...world.regionalNegotiations].filter(([id, talks]) => talks.owner === nation.id && owners.get(id) === nation.id);
  if (!local.length) return "";
  const rows = local.sort((a, b) => b[1].reviewAt - a[1].reviewAt).slice(0, 6).map(([id, talks]) => {
    const group = POPULATION_GROUPS[talks.dimension][talks.group];
    const occupier = world.occupation.mesoById.get(id);
    const backing = foreignBackingLabel(talks, (nationId) => getNationName(world, nationId));
    return `<li>${esc(districtName(id))} · ${esc(group)} · ${regionalNegotiationLabel(talks)}${occupier && occupier !== nation.id ? " (suspended)" : ""}. ${esc(translateSimText(talks.reason))}${backing ? ` <span class="society-note">${esc(backing)}</span>` : ""}</li>`;
  }).join("");
  return `<h2>Regional negotiations</h2><ul>${rows}</ul>${local.length > 6 ? `<p class="society-note">Showing six of ${local.length} districts. Hover over a district on the map to inspect its negotiations.</p>` : ""}`;
}

function renderSubjectPolitics(world: WorldState, nation: NationRuntime): string {
  const overlord = getSubjectOverlord(world, nation.id), government = overlord ? nation.subjectGovernment : undefined;
  const charter = government?.selfGovernment;
  const decisions = world.nations.flatMap((subject) => {
    const decision = subject.subjectDecision;
    if (!decision || (subject.id !== nation.id && decision.overlordId !== nation.id)) return [];
    const partner = esc(getNationName(world, subject.id === nation.id ? decision.overlordId : subject.id));
    return [{ reviewAt: decision.reviewAt,
      row: `<li>${partner} · ${decision.issue} (${decision.status}). ${esc(translateSimText(decision.reason))}</li>` }];
  }).sort((a, b) => b.reviewAt - a.reviewAt).slice(0, 6);
  if (!overlord && !decisions.length) return "";
  return `<h2>Subject relations</h2>
    ${overlord ? `<p>Independence pressure ${Math.round(government?.autonomy ?? 0)}/100 under ${esc(getNationName(world, overlord))}.</p>` : ""}
    ${charter ? `<p>Domestic self-government · Harvest levy capped at ${percent(charter.maximumLevy)}%${charter.extraIndustrialAid ? " · Increased industrial aid limit" : ""}</p>` : ""}
    ${decisions.length ? `<ul>${decisions.map(({ row }) => row).join("")}</ul>` : ""}`;
}

export function attachPoliticsControls(
  root: HTMLElement,
  world: WorldState,
  selected: () => NationId,
  partner: () => NationId,
  feedback: (message: string) => void,
) {
  const targetByNation = new Map<NationId, string>();
  root.addEventListener("change", (event) => {
    const control = event.target as HTMLSelectElement;
    if (control.matches("[data-expulsion-target]")) targetByNation.set(selected(), control.value);
  });
  root.addEventListener("click", (event) => {
    const religiousAction = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-religious-ban]")?.dataset.religiousBan;
    if (religiousAction) {
      event.stopPropagation();
      const nation = world.nations.find(({ id }) => id === selected());
      const success = nation && (religiousAction === "lift" ? endReligiousBan(world, nation) : startReligiousBan(world, nation));
      feedback(success ? tr("poReligiousOk") : tr("poReligiousNo"));
      return;
    }
    const policy = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-governance-policy]")?.dataset.governancePolicy;
    if (policy) {
      event.stopPropagation();
      const id = selected();
      feedback(setGovernancePolicy(world, id, id, policy as GovernancePolicy) ? tr("poGovOk") : tr("poGovNo"));
      return;
    }
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-expulsion-action]");
    if (action) {
      event.stopPropagation();
      const nation = world.nations.find((item) => item.id === selected());
      if (!nation) return;
      const target = root.querySelector<HTMLSelectElement>("[data-expulsion-target]");
      const group = getPersecutionTargets(world, nation).find(({ dimension, group }) => `${dimension}:${group}` === target?.value);
      const stopping = action.dataset.expulsionAction === "stop";
      const killing = action.dataset.expulsionAction === "kill";
      const success = stopping ? endDisplacementOrder(world, nation) :
        !!group && startDisplacementOrder(world, nation, group.group, killing ? "killing" : "expulsion", group.dimension);
      feedback(success ? stopping ? tr("poPersEnd") : tr("poPersIssue")
        : tr("poPersNo"));
      return;
    }
    if (!(event.target as HTMLElement).closest("[data-political-campaign]")) return;
    event.stopPropagation();
    const a = selected(), b = partner();
    const success = launchPoliticalCampaign(world, a, b);
    feedback(success ? tr("poCampOk")
      : translateSimText(getPoliticalCampaignIssue(world, a, b) ?? tr("poCampNo")));
  });
  return {
    update(nation: NationRuntime): void {
      if (root.contains(document.activeElement) && document.activeElement?.matches("[data-expulsion-target]")) return;
      const politics = getNationalPolitics(world, nation);
      const ideologies = new Map(getIdeologies(world).map((item) => [item.id, getIdeologyName(item)]));
      const name = (id: string) => esc(ideologies.get(id) ?? id);
      const character = getNationCharacter(world, nation.id);
      const democracy = politics.system === "democracy";
      const active = getWarDeclarationMode(world) === "diplomacy" && nation.macroRegionIds.length > 0;
      const next = remainingDaysUntilSlowTick(world.time.fastTick, politics.nextMandateAt);
      const target = partner();
      const issue = getPoliticalCampaignIssue(world, nation.id, target);
      const partnerNation = world.nations.find((item) => item.id === target && item.macroRegionIds.length > 0);
      const partnerPolitics = partnerNation ? getNationalPolitics(world, partnerNation) : undefined;
      const targets = getPersecutionTargets(world, nation), order = nation.displacementOrder;
      const cooldown = Math.max(0, (nation.nextDisplacementOrderAt ?? 0) - world.time.slowTick);
      const targetGroup = targetByNation.get(nation.id);
      const parties = [...politics.support].sort((a, b) => (politics.seats.get(b[0]) ?? 0) - (politics.seats.get(a[0]) ?? 0) || b[1] - a[1]);
      const ban = politics.suppression;
      const governance = nation.governance;
      const faithBan = getReligiousBan(world, nation);
      root.innerHTML = `<h2>${democracy ? tr("poDemocracy") : tr("poMonarchy")}</h2>
        <p><strong>${tr("poGoverning")}</strong> ${name(politics.governingIdeologyId)}</p>
        ${nation.ruler ? `<p><strong>${tr(HEAD_KEYS[getGovernmentForm(world, nation)])}</strong> (${tr(FORM_KEYS[getGovernmentForm(world, nation)])}) <strong></strong> ${esc(nation.ruler.name)} · ${tr("poReign", Math.max(0, getWeatherYear(world) - nation.ruler.enthronedYear))}</p>${nation.ruler.regent ? `<p>${tr("poRegency", esc(nation.ruler.regent), Math.max(0, (nation.ruler.regencyUntilYear ?? 0) - getWeatherYear(world)))}</p>` : ""}` : ""}
        ${ban && ban.until > world.time.slowTick ? `<p>${tr("poBanned", name(ban.ideologyId), remainingDaysUntilSlowTick(world.time.fastTick, ban.until))}</p>` : ""}
        ${hasPoliticalTurbulence(world) ? `<h2>${tr("poGovTitle")}</h2>
          <p>${tr("poGovLine", Math.round(governance?.stability ?? 100), Math.round((governance?.diversity ?? 0) * 100))}</p>
          <p class="society-note">${tr("poGovNote")}</p>
          <div class="society-actions">${(["centralized", "autonomy", "assimilation"] as const).map((policy) =>
            `<button type="button" data-governance-policy="${policy}" aria-pressed="${(governance?.policy ?? "centralized") === policy}">${ADMINISTRATION_LABELS[policy]}</button>`).join("")}</div>` : ""}
        ${nation.populationPolicy ? `<p><strong>${populationPolicyTitle(nation.populationPolicy)}</strong> · ${nation.populationPolicy.type === "homeland" ? tr("poHomeland") : tr("poStateReligion")}</p>` : ""}
        ${renderGovernorates(world, nation)}
        ${renderFaithCulture(world, nation)}
        ${renderColonySections(world, nation.id)}
        ${renderIdentityGovernment(world, nation)}
        ${renderRegionalNegotiations(world, nation)}
        ${renderSubjectPolitics(world, nation)}
        ${hasPoliticalTurbulence(world) && getRecognizedFaith(nation) !== undefined ? `<h2>${tr("poReligTitle")}</h2>
          <p class="society-note">${faithBan ? tr("poReligActive", POPULATION_GROUPS.faith[faithBan.allowedFaith], remainingDaysUntilSlowTick(world.time.fastTick, faithBan.until)) : tr("poReligWarn")}</p>
          ${faithBan ? `<button type="button" data-religious-ban="lift">${tr("poReligLift")}</button>` :
            `<button type="button" data-religious-ban="start" ${!active || (nation.nextReligiousBanAt ?? 0) > world.time.slowTick ? "disabled" : ""}>${tr("poReligStart")}</button>`}` : ""}
        <p class="society-note">${active ? tr(democracy ? "poNextElection" : "poNextSuccession", next) : tr("poPaused")}
        · ${tr("poCharacter", getDoctrineName(character.doctrine), Math.round(character.aggression * 100), Math.round(character.cooperation * 100))}</p>
        <p class="society-note">${democracy ? tr("poDemNote") : tr("poMonNote")}</p>
        <table><thead><tr><th>${tr("poThIdeology")}</th><th>${democracy ? tr("poThPublic") : tr("poThCourt")}</th>${democracy ? `<th>${tr("poThSeats")}</th>` : ""}<th>${tr("poThRole")}</th></tr></thead>
        <tbody>${parties.map(([id, share]) => `<tr><td>${name(id)}</td><td>${share}%</td>${democracy ? `<td>${politics.seats.get(id) ?? 0}</td>` : ""}<td>${id === politics.governingIdeologyId ? tr("poLeads") : politics.coalition.includes(id) ? tr("poCoalition") : tr("poOpposition")}</td></tr>`).join("")}</tbody></table>
        ${targets.length || order ? `<h2>${tr("poPersTitle")}</h2>
        <p class="society-note">${tr("poPersNote")}</p>
        ${order ? `<p>${tr(order.mode === "killing" ? "poOrderKill" : "poOrderExpel", POPULATION_GROUPS[order.dimension][order.group], remainingDaysUntilSlowTick(world.time.fastTick, order.until), (order.mode === "killing" ? (order.killed ?? 0) : order.displaced).toFixed(2))}</p>
        <button type="button" data-expulsion-action="stop">${tr("poOrderEnd")}</button>` : `<label>${tr("poTargetGroup")} <select data-expulsion-target>
        ${targets.map(({ dimension, group, name }) => {
          const value = `${dimension}:${group}`;
          return `<option value="${value}" ${targetGroup === value ? "selected" : ""}>${name} (${DIMENSION_LABELS[dimension]})</option>`;
        }).join("")}</select></label>
        <div class="society-actions"><button type="button" data-expulsion-action="expel" ${!active || cooldown ? "disabled" : ""}>${tr("poExpel")}</button>
        ${hasPoliticalTurbulence(world) ? `<button type="button" data-expulsion-action="kill" ${!active || cooldown ? "disabled" : ""}>${tr("poKill")}</button>` : ""}</div>
        ${cooldown ? `<p class="society-note">${tr("poCooldown", slowTicksToDays(cooldown))}</p>` : ""}`}` : ""}
        <h2>${tr("poOutTitle")}</h2>
        <p class="society-note">${tr("poOutNote", esc(getNationName(world, target)))}</p>
        ${partnerPolitics ? `<p class="society-note">${tr("poPartner", name(partnerPolitics.governingIdeologyId), name(politics.governingIdeologyId), partnerPolitics.support.get(politics.governingIdeologyId) ?? 0)}</p>` : ""}
        <button type="button" data-political-campaign ${issue ? "disabled" : ""}>${tr("poPromote", name(politics.governingIdeologyId), POLITICAL_CAMPAIGN_COST)}</button>
        ${issue ? `<p class="society-note">${esc(translateSimText(issue))}</p>` : ""}`;
    },
  };
}
