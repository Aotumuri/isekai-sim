import { tr } from "./i18n";
import { WORLD_BALANCE } from "../data/balance";
import { remainingDaysUntilSlowTick, slowTicksToDays } from "../sim/time";
import { getDomesticUnrest } from "../sim/domestic-unrest";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { allFieldUnits, DEMOBILIZATION_GRACE_DAYS, getArmyLimits, getMobilization, type MobilizationPolicy } from "../sim/mobilization";

export function attachMobilizationControls(root: HTMLElement, world: WorldState, selected: () => NationId,
  feedback: (message: string) => void): { update: () => void } {
  root.innerHTML = `<h2>${tr("mobTitle")}</h2><p class="society-note">${tr("mobIntro")}</p>
    <label>${tr("mobPolicy")}<select data-mobilization-policy aria-label="${tr("mobPolicy")}"><option value="automatic">${tr("mobAuto")}</option><option value="limited">${tr("mobLimited")}</option><option value="total">${tr("mobTotal")}</option></select></label>
    <div data-mobilization-view="status"></div><div class="mobilization-metrics" data-mobilization-view="metrics"></div>
    <h3 data-mobilization-view="support-label">${tr("mobSupport")}</h3><progress data-mobilization-view="support" aria-label="${tr("mobSupport")}" max="100"></progress>
    <h3 data-mobilization-view="strain-label">${tr("mobStrain")}</h3><progress data-mobilization-view="strain" aria-label="${tr("mobStrain")}" max="100"></progress>
    <h3 data-mobilization-view="readiness-label">${tr("mobReadiness")}</h3><progress data-mobilization-view="readiness" aria-label="${tr("mobReadiness")}" max="100"></progress>
    <p class="society-note">${tr("mobNote1")}</p>
    <h3>${tr("mobStability")}</h3><progress data-mobilization-view="unrest" aria-label="${tr("mobUnrestAria")}" max="100"></progress><p class="society-note" data-mobilization-view="unrest-status"></p>
    <h3>${tr("mobRecruitment")}</h3><div data-mobilization-view="history"></div>
    <p class="society-note">${tr("mobNote2")}</p>
    <p class="society-note">${tr("mobNote3", DEMOBILIZATION_GRACE_DAYS)}</p>`;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-mobilization-view="${name}"]`)!;
  const policy = root.querySelector<HTMLSelectElement>("[data-mobilization-policy]")!;
  const labels = { standing: tr("mobPhaseStanding"), alert: tr("mobPhaseAlert"), mobilizing: tr("mobPhaseMobilizing"), war: tr("mobPhaseWar"), demobilizing: tr("mobPhaseDemob") };
  const phaseNames = { stable: tr("phStable"), discontent: tr("phDiscontent"), crisis: tr("phCrisis"), revolution: tr("phRevolution"), recovering: tr("phRecovering") };
  const update = () => {
    const nation = world.nations.find((item) => item.id === selected()); if (!nation) return;
    const item = getMobilization(world, nation.id), limits = getArmyLimits(world, nation, item), enabled = !!world.settings?.mobilizationEnabled;
    if (document.activeElement !== policy) policy.value = item.policy;
    policy.disabled = !enabled;
    const own = allFieldUnits(world).filter((unit) => unit.nationId === nation.id || unit.volunteerOriginId === nation.id);
    const land = own.filter((unit) => unit.domain === "land").length;
    view("status").textContent = enabled ? tr("mobStatusLine", labels[item.phase], item.burden >= 70 ? tr("mobStrainSevere") : item.burden >= 40 ? tr("mobStrainRising") : tr("mobStrainOk")) : tr("mobDisabled");
    view("metrics").innerHTML = [[tr("mobMFielded"), land], [tr("mobMAuthorized"), limits.authorized], [tr("mobMStanding"), limits.standing], [tr("mobMCeiling"), limits.maximum],
      [tr("mobMPool"), Math.floor(nation.resources.manpower)], [tr("mobMEnlisted"), Math.round(own.filter((unit) => (unit.volunteerOriginId ?? unit.nationId) === nation.id).reduce((sum, unit) => sum + unit.manpower, 0))],
      [tr("mobMAbroad"), own.filter((unit) => unit.volunteerOriginId === nation.id && unit.nationId !== nation.id).length],
      [tr("mobMForeign"), own.filter((unit) => unit.nationId === nation.id && unit.volunteerOriginId && unit.volunteerOriginId !== nation.id).length], [tr("mobMPenalty"), `${Math.round(item.appliedSupportPenalty * 100)}%`]].map(([label, value]) => `<span>${label}<strong>${value}</strong></span>`).join("");
    view("support-label").textContent = tr("mobSupportLabel", Math.round(nation.warCooperation * 100));
    view("strain-label").textContent = tr("mobStrainLabel", item.burden.toFixed(1));
    view("readiness-label").textContent = tr("mobReadinessLabel", Math.round(item.readiness * 100));
    (view("support") as HTMLProgressElement).value = nation.warCooperation * 100;
    (view("strain") as HTMLProgressElement).value = item.burden;
    (view("readiness") as HTMLProgressElement).value = item.readiness * 100;
    const unrest = getDomesticUnrest(world, nation.id);
    (view("unrest") as HTMLProgressElement).value = unrest.pressure;
    view("unrest-status").textContent = tr("mobUnrestStatus", unrest.pressure.toFixed(1), phaseNames[unrest.phase], slowTicksToDays(unrest.lowSupportSlowTicks), slowTicksToDays(WORLD_BALANCE.war.civilWar.minimumCrisisSlowTicks)) + (unrest.cooldownUntilSlowTick > world.time.slowTick ? tr("mobRecovery", remainingDaysUntilSlowTick(world.time.fastTick, unrest.cooldownUntilSlowTick)) : "");
    view("history").textContent = tr("mobHistory", item.recruited, item.demobilized, Math.round(item.returnedManpower), item.recoveredWeapons.toFixed(1), Math.floor(item.continuousDeployment));
  };
  policy.addEventListener("change", () => {
    getMobilization(world, selected()).policy = policy.value as MobilizationPolicy;
    feedback(tr("mobFbPolicy")); update();
  });
  return { update };
}
