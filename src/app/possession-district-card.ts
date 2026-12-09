// Builds the possession deck card that sends troops to the district clicked on the map.
import { clearPlayerMovementOrders, issuePlayerLandOrder, setPlayerCommandMode } from "../sim/player-land-orders";
import { getPlayerNation } from "../sim/player-nation";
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
    <p class="possession-hint" data-available></p></div>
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
    const next = `${target ?? ""}:${owner ?? ""}:${idle}:${player.landOrders.size}:${status}:${tr("pcDistrictTitle")}`;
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
    q("[data-status]").textContent = status;
  };
}
