// Builds the possession deck card that sends troops to the district clicked on the map.
import { clearPlayerMovementOrders, issuePlayerLandOrder, setPlayerCommandMode } from "../sim/player-land-orders";
import { getPlayerNation } from "../sim/player-nation";
import { advanceFrontTo, launchLandingAt } from "../sim/player-fronts";
import { findWar } from "../sim/war-state";
import { selectMapNation } from "../render/map-view-state";
import { getMapView } from "../render/map-view-state";
import { addDealDistrict } from "./possession-deal-card";
import { getNationName } from "../sim/nation-identity";
import { getOwnerByMesoId } from "../sim/world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import { districtName } from "./territory-controls";

/**
 * Attaches the military card; troops are chosen by the AI nearest-first, so the player only picks a place and a number.
 *
 * @param host Element the card is appended to.
 * @param world World the orders are issued in.
 * @param getDestination Returns the district currently selected on the map.
 * @returns A function that refreshes the card.
 */
export function attachPossessionDistrictCard(host: HTMLElement, world: WorldState, getDestination: () => MesoRegionId | null): () => void {
  const card = document.createElement("section");
  card.className = "possession-card";
  card.innerHTML = `<h3 data-title></h3><p data-place></p>
    <div data-orders><div class="possession-actions"><label><span data-count-label></span> <input data-count type="number" min="1" value="1"></label>
    <button type="button" data-send></button><button type="button" data-recall></button></div>
    <p class="possession-hint" data-available></p>
    <div class="possession-actions" data-war-actions><button type="button" data-advance></button><button type="button" data-land></button></div>
    <p class="possession-hint" data-war-hint></p>
    <div class="possession-actions" data-deal-actions><button type="button" data-deal-give></button><button type="button" data-deal-get></button></div></div>
    <p role="status" data-status></p>`;
  host.append(card);
  const q = <T extends HTMLElement>(selector: string) => card.querySelector<T>(selector)!;
  const count = q<HTMLInputElement>("[data-count]");
  let status = "";
  let actor = "";
  let shown = "";

  q("[data-send]").onclick = () => {
    const target = getDestination();
    const issued = target ? issuePlayerLandOrder(world, target, count.valueAsNumber) : 0;
    status = issued ? tr("pcSent", issued) : tr("pcSendFailed");
    shown = "";
  };
  q("[data-advance]").onclick = () => {
    const target = getDestination();
    status = target && advanceFrontTo(world, target, 1) ? tr("pcAdvanceSet") : tr("pcSendFailed");
    shown = "";
  };
  q("[data-land]").onclick = () => {
    const target = getDestination();
    status = target && launchLandingAt(world, target, Math.max(1, count.valueAsNumber || 1)) ? tr("pcLandingQueued") : tr("pcLandingFailed");
    shown = "";
  };
  q("[data-deal-give]").onclick = () => {
    const target = getDestination(), partner = getMapView(world).targetNationId;
    if (target && partner) addDealDistrict(world, partner, "offered", target);
    shown = "";
  };
  q("[data-deal-get]").onclick = () => {
    const target = getDestination(), owner = target ? getOwnerByMesoId(world).get(target) : undefined;
    if (!target || !owner) return;
    selectMapNation(world, owner);
    addDealDistrict(world, owner, "requested", target);
    shown = "";
  };
  q("[data-recall]").onclick = () => { clearPlayerMovementOrders(world); status = tr("pcRecalled"); shown = ""; };

  return () => {
    const player = getPlayerNation(world);
    if (!player) return;
    // Assisted mode lets the AI keep commanding every unit that has no player order.
    if (player.commandMode === "manual") setPlayerCommandMode(world, "assisted");
    if (player.nationId !== actor) { actor = player.nationId; status = ""; shown = ""; }
    const target = getDestination();
    const idle = world.units.filter((unit) => unit.domain === "land" && unit.nationId === player.nationId && unit.manpower > 0 && !player.landOrders.has(unit.id)).length;
    const owner = target ? getOwnerByMesoId(world).get(target) : undefined;
    const atWar = !!owner && owner !== player.nationId && !!findWar(world.wars, player.nationId, owner);
    const isPort = !!target && world.mesoRegions.find((region) => region.id === target)?.building === "port";
    const partner = getMapView(world).targetNationId;
    const next = `${target ?? ""}:${owner ?? ""}:${atWar}:${partner ?? ""}:${idle}:${player.landOrders.size}:${status}:${tr("pcDistrictTitle")}`;
    if (next === shown) return;
    shown = next;
    card.hidden = !target;
    q("[data-title]").textContent = tr("pcDistrictTitle");
    q("[data-place]").textContent = !target ? tr("pcDistrictNone")
      : owner ? tr("pcDistrictOwner", districtName(target), getNationName(world, owner)) : tr("pcDistrictUnowned", districtName(target));
    q("[data-orders]").hidden = !target;
    q("[data-count-label]").textContent = tr("pcSendCount");
    count.max = String(Math.max(1, idle));
    q("[data-available]").textContent = `${tr("pcAvailable", idle)}${player.landOrders.size ? ` · ${tr("pcOrdersActive", player.landOrders.size)}` : ""}`;
    q<HTMLButtonElement>("[data-send]").textContent = tr("pcSend");
    q<HTMLButtonElement>("[data-send]").disabled = idle === 0;
    q<HTMLButtonElement>("[data-recall]").textContent = tr("pcRecall");
    q<HTMLButtonElement>("[data-recall]").disabled = player.landOrders.size === 0;
    q("[data-war-actions]").hidden = !atWar;
    q("[data-war-hint]").hidden = !atWar;
    q("[data-war-hint]").textContent = tr("pcWarActionsHint");
    q("[data-advance]").textContent = tr("pcAdvanceHere");
    q<HTMLButtonElement>("[data-land]").textContent = tr("pcLandHere");
    q<HTMLButtonElement>("[data-land]").disabled = !isPort;
    q("[data-land]").title = isPort ? "" : tr("pcLandNeedsPort");
    q("[data-deal-actions]").hidden = !target || (owner !== player.nationId && !owner);
    q<HTMLButtonElement>("[data-deal-give]").hidden = owner !== player.nationId;
    q<HTMLButtonElement>("[data-deal-give]").disabled = !partner;
    q<HTMLButtonElement>("[data-deal-give]").title = partner ? "" : tr("pcDealPickPartner");
    q("[data-deal-give]").textContent = tr("pcDealAddGive");
    q<HTMLButtonElement>("[data-deal-get]").hidden = !owner || owner === player.nationId;
    q("[data-deal-get]").textContent = tr("pcDealAddGet");
    q("[data-status]").textContent = status;
  };
}
