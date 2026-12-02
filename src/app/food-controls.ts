import { tr } from "./i18n";
import { slowTicksToDays } from "../sim/time";
import { expandGrainStorage, grainStorageCost, GRAIN_STORAGE_MAX } from "../sim/grain-storage";
import { canIrrigate, installIrrigation, IRRIGATION_COST } from "../sim/irrigation";
import type { MesoRegionId } from "../worldgen/meso-region";
import { RATION_POLICIES, setFoodAsylum, setGrainExportProtection, setRationPolicy, type RationPolicy } from "../sim/ration-policy";
import { FAMINE_THRESHOLD, FOOD_INTERVAL, foodReserveDays, foodStorageLimit } from "../sim/food-supply";
import { getTradeValue } from "../sim/market-prices";
import { hasTradeAgreement, proposeResourceTrade, resourceReserve, sendGrainAid } from "../sim/international-trade";
import { isNationActive } from "../sim/nation-active";
import type { NationRuntime } from "../sim/nation-runtime";
import { getWarDeclarationMode } from "../sim/simulation-settings";
import { FOOD_LEVY_RATES, setSubjectFoodLevy } from "../sim/subject-food-levy";
import { getSubjectOverlord } from "../sim/subject-governments";
import { hasTradeEmbargo, isTradeEmbargoed, setTradeEmbargo } from "../sim/trade-embargo";
import type { WorldState } from "../sim/world-state";
import type { NationId } from "../worldgen/nation";

const quantity = (amount: number): string => amount.toFixed(1);

export function attachFoodControls(root: HTMLElement, world: WorldState, selected: () => NationId,
  partner: () => NationId, feedback: (message: string) => void) {
  root.innerHTML = `
    <h2>${tr("fdTitle")}</h2>
    <p data-food-view="stock"></p><p class="society-note" data-food-view="balance"></p>
    <p data-food-view="status"></p><p class="society-note" data-food-view="deaths"></p>
    <p class="society-note">${tr("fdMapNote")}</p>
    <label>${tr("fdRation")}<select data-food-control="rations"><option value="normal">${tr("fdRationNormal")}</option><option value="conserve">${tr("fdRationConserve")}</option><option value="emergency">${tr("fdRationEmergency")}</option></select></label>
    <label><input type="checkbox" data-food-control="asylum">${tr("fdAsylum")}</label>
    <p class="society-note" data-food-view="refugees"></p>
    <button type="button" data-food-action="storage">${tr("fdExpandStorage")}</button>
    <p class="society-note" data-food-view="storage"></p>
    <h2>${tr("fdIrrigation")}</h2><label>${tr("fdFarmDistrict")}<select data-food-control="irrigation"></select></label>
    <button type="button" data-food-action="irrigate">${tr("fdBuildIrrigation")}</button>
    <p class="society-note">${tr("fdIrrigationNote", IRRIGATION_COST.cash, IRRIGATION_COST.steel)}</p>
    <label><input type="checkbox" data-food-control="export-protection">${tr("fdProtect")}</label>
    <h2>${tr("fdTradeTitle")}</h2>
    <p class="society-note">${tr("fdTradeNote")}</p>
    <label>${tr("fdQuantity")}<input type="number" min="1" max="1000" step="1" value="20" data-food-control="amount"></label>
    <div class="society-actions"><button type="button" data-food-action="buy">${tr("fdBuy")}</button><button type="button" data-food-action="aid">${tr("fdAid")}</button><button type="button" data-food-action="embargo"></button></div>
    <p class="society-note" data-food-view="trade"></p>
    <h2>${tr("fdSubjects")}</h2>
    <label>${tr("fdLevyShare")}<select data-food-control="levy">${FOOD_LEVY_RATES.map((rate) => `<option value="${rate}">${Math.round(rate * 100)}%</option>`).join("")}</select></label>
    <p class="society-note" data-food-view="levy"></p>`;
  const view = (name: string) => root.querySelector<HTMLElement>(`[data-food-view="${name}"]`)!;
  const buy = root.querySelector<HTMLButtonElement>('[data-food-action="buy"]')!;
  const aid = root.querySelector<HTMLButtonElement>('[data-food-action="aid"]')!;
  const embargo = root.querySelector<HTMLButtonElement>('[data-food-action="embargo"]')!;
  const amount = root.querySelector<HTMLInputElement>('[data-food-control="amount"]')!;
  const levy = root.querySelector<HTMLSelectElement>('[data-food-control="levy"]')!;
  const rations = root.querySelector<HTMLSelectElement>('[data-food-control="rations"]')!;
  const irrigation = root.querySelector<HTMLSelectElement>('[data-food-control="irrigation"]')!;
  const irrigate = root.querySelector<HTMLButtonElement>('[data-food-action="irrigate"]')!;
  let irrigationKey = "";
  const asylum = root.querySelector<HTMLInputElement>('[data-food-control="asylum"]')!;
  const storage = root.querySelector<HTMLButtonElement>('[data-food-action="storage"]')!;
  const protection = root.querySelector<HTMLInputElement>('[data-food-control="export-protection"]')!;
  const price = () => Number(amount.value) * getTradeValue(world, "food");

  function update(nation: NationRuntime): void {
    const target = world.nations.find((item) => item.id === partner()), food = nation.food;
    const enabled = world.settings?.foodEnabled !== false;
    const domestic = enabled && !!food && isNationActive(nation);
    view("stock").textContent = domestic ? tr("fdStock", quantity(food.stock), quantity(foodStorageLimit(food.demand, food.storageLevel)))
      : enabled ? tr("fdNoSupply") : tr("fdPaused");
    const level = food?.storageLevel ?? 0, storageCost = grainStorageCost(level);
    storage.disabled = !domestic || level >= GRAIN_STORAGE_MAX || (nation.treasury?.balance ?? 0) < storageCost.cash ||
      nation.resources.steel < storageCost.steel;
    view("storage").textContent = level >= GRAIN_STORAGE_MAX ? tr("fdStorageFull")
      : tr("fdStorageLine", level, GRAIN_STORAGE_MAX, storageCost.cash, storageCost.steel);
    const key = `${nation.id}:${world.territoryVersion}:${world.irrigatedDistricts?.size ?? 0}`;
    if (key !== irrigationKey) {
      irrigationKey = key;
      const previous = irrigation.value;
      const sites = [...(world.agriculturalLand?.keys() ?? [])].filter((id) => canIrrigate(world, nation.id, id));
      irrigation.replaceChildren(...sites.map((id) => new Option(tr("fdDistrict", id.replace("meso-", "")), id)));
      if (sites.includes(previous as MesoRegionId)) irrigation.value = previous;
    }
    irrigation.disabled = !domestic || !irrigation.options.length;
    irrigate.disabled = irrigation.disabled || (nation.treasury?.balance ?? 0) < IRRIGATION_COST.cash ||
      nation.resources.steel < IRRIGATION_COST.steel;
    asylum.disabled = !domestic;
    asylum.checked = food?.asylum ?? false;
    view("refugees").textContent = domestic ? tr("fdRefugees", (food.refugeesReceived ?? 0).toFixed(2)) : "";
    protection.disabled = !domestic;
    protection.checked = food?.protectGrainExports ?? false;
    rations.disabled = !domestic;
    rations.value = food?.rationPolicy ?? "normal";
    if (domestic) {
      const transfer = food.levy ?? 0;
      const days = foodReserveDays(food);
      view("balance").textContent = tr("fdBalance", slowTicksToDays(FOOD_INTERVAL), quantity(food.harvest), quantity(food.demand), `${transfer >= 0 ? "+" : ""}${quantity(transfer)}`);
      const status = food.shortageCycles >= FAMINE_THRESHOLD ? tr("fdFamine") : food.rationCoverage + 1e-8 < RATION_POLICIES[food.rationPolicy ?? "normal"] ? tr("fdShortage") : Number.isFinite(days) ? tr("fdUsingReserves") : tr("fdRationsMet");
      view("status").textContent = tr("fdStatusLine", status, Math.round(food.rationCoverage * 100), Number.isFinite(days) ? tr("fdReserveLasts", days) : "");
      view("deaths").textContent = food.deaths > 0 ? tr("fdDeaths", food.deaths.toFixed(2)) : "";
    } else for (const key of ["balance", "status", "deaths"]) view(key).textContent = "";
    const trade = !!target && target !== nation && isNationActive(nation) && isNationActive(target) &&
      getWarDeclarationMode(world) === "diplomacy" && !!world.settings?.tradeEnabled;
    const ownEmbargo = !!target && hasTradeEmbargo(world, nation.id, target.id);
    const blocked = !!target && isTradeEmbargoed(world, nation.id, target.id);
    embargo.textContent = ownEmbargo ? tr("fdLiftEmbargo") : tr("fdImposeEmbargo");
    embargo.disabled = !trade;
    const agreement = !!target && hasTradeAgreement(world, nation.id, target.id);
    const offered = Number(amount.value), validAmount = amount.validity.valid && Number.isFinite(offered) && offered >= 1;
    buy.disabled = !domestic || !trade || blocked || !agreement || !validAmount || !target?.food || !target.treasury ||
      !nation.treasury || nation.treasury.balance < price() + resourceReserve(nation, "cash") ||
      target.food.stock < offered + resourceReserve(target, "food");
    aid.disabled = !domestic || !trade || blocked || !agreement || !validAmount || !target?.food ||
      food.stock < offered + resourceReserve(nation, "food");
    view("trade").textContent = blocked ? tr("fdEmbargoBlocks") :
      tr("fdTradeLine", quantity(validAmount ? price() : 0), target?.food ? tr("fdPartnerExportable", quantity(Math.max(0, target.food.stock - resourceReserve(target, "food")))) : tr("fdPartnerNoStock"), trade && !agreement ? tr("fdNeedPact") : "");
    const subject = !!target && getSubjectOverlord(world, target.id) === nation.id;
    levy.disabled = !domestic || !subject;
    levy.value = String(subject ? target.subjectGovernment?.foodLevy ?? 0 : 0);
    view("levy").textContent = subject
      ? tr("fdLevyActive")
      : tr("fdLevyHint");
  }

  const refresh = () => {
    const nation = world.nations.find((item) => item.id === selected());
    if (nation) update(nation);
  };
  protection.addEventListener("change", () => {
    setGrainExportProtection(world, selected(), protection.checked);
    refresh();
  });
  storage.addEventListener("click", () => {
    const expanded = expandGrainStorage(world, selected());
    feedback(expanded ? tr("fdFbStorage") : tr("fdFbStorageFail"));
    refresh();
  });
  asylum.addEventListener("change", () => {
    setFoodAsylum(world, selected(), asylum.checked);
    refresh();
  });
  irrigate.addEventListener("click", () => {
    const built = installIrrigation(world, selected(), irrigation.value as MesoRegionId);
    feedback(built ? tr("fdFbIrrigation") : tr("fdFbIrrigationFail"));
    refresh();
  });
  rations.addEventListener("change", () => {
    if (setRationPolicy(world, selected(), rations.value as RationPolicy)) feedback(tr("fdFbRation"));
    refresh();
  });
  amount.addEventListener("input", refresh);
  levy.addEventListener("change", () => {
    if (setSubjectFoodLevy(world, selected(), partner(), Number(levy.value))) feedback(tr("fdFbLevy"));
    refresh();
  });
  aid.addEventListener("click", () => {
    const sent = sendGrainAid(world, selected(), partner(), Number(amount.value));
    feedback(sent ? tr("fdFbAid") : tr("fdFbAidFail"));
    refresh();
  });
  buy.addEventListener("click", () => {
    const success = proposeResourceTrade(world, partner(), selected(), "food", Number(amount.value), "cash", price());
    feedback(success ? tr("fdFbBuy") : tr("fdFbBuyFail"));
    refresh();
  });
  embargo.addEventListener("click", () => {
    const enabled = !hasTradeEmbargo(world, selected(), partner());
    if (setTradeEmbargo(world, selected(), partner(), enabled)) feedback(enabled ? tr("fdFbEmbargoOn") : tr("fdFbEmbargoOff"));
    refresh();
  });
  return { update };
}
