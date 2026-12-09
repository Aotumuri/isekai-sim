// Hosts the single nation command deck: nation status, autopilot switches, decisions, and the two contextual map cards.
import { getMapView, selectMapNation } from "../render/map-view-state";
import { getDomesticUnrest } from "../sim/domestic-unrest";
import { isNationActive } from "../sim/nation-active";
import { getNationName } from "../sim/nation-identity";
import { enterPlayerNation, getPlayerNation, leavePlayerNation } from "../sim/player-nation";
import { setPlayerCommandMode } from "../sim/player-land-orders";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import { attachPossessionDistrictCard } from "./possession-district-card";
import { attachPossessionTargetCard } from "./possession-target-card";

/**
 * Attaches the possession deck. Unpossessed, it shows only a "take control" card for the selected nation.
 *
 * @param root Element the deck is appended to.
 * @param world World the deck reads and changes.
 * @param getDestination Returns the district currently selected on the map.
 * @param setGovernmentHost Moves the advanced ministries drawer into a host element, or back out with null.
 * @param openNegotiations Opens the peace terms view of the ministries drawer.
 * @returns A function that refreshes the deck.
 */
export function attachPossessionDeck(
  root: HTMLElement, world: WorldState, getDestination: () => MesoRegionId | null,
  setGovernmentHost: (host: HTMLElement | null) => void, openNegotiations: () => void,
): () => void {
  const panel = document.createElement("aside");
  panel.className = "map-controls possession-deck";
  panel.innerHTML = `<header><div class="possession-title"><small data-caption></small><button type="button" data-leave hidden></button></div><h2 data-name></h2><p data-summary></p></header>
    <button type="button" data-enter></button>
    <div data-command hidden>
      <div class="possession-stats" data-stats></div>
      <details class="possession-card"><summary data-autopilot-title></summary>
        <label><input type="checkbox" data-economy> <span data-economy-label></span></label>
        <label><input type="checkbox" data-all> <span data-all-label></span></label>
        <p class="possession-hint" data-autopilot-hint></p></details>
      <section class="possession-card"><h3 data-attention-title></h3><div data-attention></div></section>
      <div data-cards></div>
      <button type="button" data-advanced></button>
      <div data-ministries></div>
    </div>`;
  root.append(panel);
  const q = <T extends HTMLElement>(selector: string) => panel.querySelector<T>(selector)!;
  const cards = q("[data-cards]");
  const refreshTarget = attachPossessionTargetCard(cards, world, () => { setAdvanced(true); openNegotiations(); });
  const refreshDistrict = attachPossessionDistrictCard(cards, world, getDestination);
  let advanced = false;
  let shown = "";
  const setAdvanced = (open: boolean) => { advanced = open; setGovernmentHost(open && getPlayerNation(world) ? q("[data-ministries]") : null); shown = ""; };

  q<HTMLInputElement>("[data-economy]").onchange = (event) => {
    const player = getPlayerNation(world);
    if (player) player.delegateEconomy = (event.target as HTMLInputElement).checked;
  };
  q<HTMLInputElement>("[data-all]").onchange = (event) => {
    const player = getPlayerNation(world);
    if (player) player.automaticGovernment = (event.target as HTMLInputElement).checked;
  };
  q("[data-advanced]").onclick = () => setAdvanced(!advanced);
  q("[data-enter]").onclick = () => {
    const id = getMapView(world).selectedNationId;
    if (!id || !enterPlayerNation(world, id)) return;
    const player = getPlayerNation(world)!;
    // The AI keeps the economy and the army; the player starts with diplomacy and troop orders only.
    player.delegateEconomy = true;
    setPlayerCommandMode(world, "assisted");
    getMapView(world).targetNationId = null;
    selectMapNation(world, id);
    update();
  };
  q("[data-leave]").onclick = () => {
    const id = getPlayerNation(world)?.nationId;
    setAdvanced(false);
    leavePlayerNation(world);
    if (id) selectMapNation(world, id);
    update();
  };

  const renderAttention = (id: string) => {
    const list = q("[data-attention]");
    const wars = world.wars.filter((war) => war.nationAId === id || war.nationBId === id);
    list.replaceChildren(...(wars.length ? wars.map((war) => {
      const enemy = war.nationAId === id ? war.nationBId : war.nationAId;
      const row = document.createElement("button");
      row.type = "button";
      row.textContent = tr("pcWarRow", getNationName(world, enemy));
      row.onclick = () => selectMapNation(world, enemy);
      return row;
    }) : [Object.assign(document.createElement("p"), { textContent: tr("pcAttentionNone") })]));
  };

  const update = () => {
    const player = getPlayerNation(world);
    const id = player?.nationId ?? getMapView(world).selectedNationId;
    const nation = world.nations.find((entry) => entry.id === id);
    panel.hidden = !nation;
    document.body.classList.toggle("possessing", !!player);
    if (!nation) { if (advanced && !player) setAdvanced(false); return; }
    q("[data-command]").hidden = !player;
    q("[data-leave]").hidden = !player;
    q("[data-enter]").hidden = !!player || !isNationActive(nation);
    const wars = world.wars.filter((war) => war.nationAId === nation.id || war.nationBId === nation.id).length;
    const stats = player ? `${Math.floor(nation.treasury?.balance ?? 0)}|${Math.floor(nation.food?.stock ?? 0)}|${Math.round(getDomesticUnrest(world, nation.id).pressure)}|${world.units.filter((unit) => unit.nationId === nation.id && unit.manpower > 0).length}` : "";
    const key = `${nation.id}:${!!player}:${wars}:${nation.macroRegionIds.length}:${stats}:${player?.delegateEconomy}:${player?.automaticGovernment}:${advanced}:${tr("pcPanelAria")}:${[...world.wars.map((war) => war.nationAId + war.nationBId)].join(",")}`;
    if (key !== shown) {
      shown = key;
      panel.setAttribute("aria-label", tr("pcPanelAria"));
      q("[data-caption]").textContent = tr(player ? "pcControlledNation" : "pcSelectedNation");
      q("[data-name]").textContent = getNationName(world, nation.id);
      q("[data-summary]").textContent = tr("pcSummary", nation.macroRegionIds.length, wars ? tr("pcWarsCount", wars) : tr("pcAtPeace"));
      q("[data-enter]").textContent = tr("pcTakeControl");
      if (player) {
        const [treasury, grain, unrest, army] = stats.split("|");
        q("[data-stats]").innerHTML = [["pcStatTreasury", treasury], ["pcStatGrain", grain], ["pcStatUnrest", `${unrest}%`], ["pcStatArmy", army]]
          .map(([label, value]) => `<span><small>${tr(label as "pcStatTreasury")}</small><b>${value}</b></span>`).join("");
        q("[data-autopilot-title]").textContent = tr("pcAutopilotTitle");
        q("[data-economy-label]").textContent = tr("pcAutopilotEconomy");
        q("[data-all-label]").textContent = tr("pcAutopilotAll");
        q("[data-autopilot-hint]").textContent = tr("pcAutopilotHint");
        q<HTMLInputElement>("[data-economy]").checked = player.delegateEconomy === true || player.automaticGovernment;
        q<HTMLInputElement>("[data-economy]").disabled = player.automaticGovernment;
        q<HTMLInputElement>("[data-all]").checked = player.automaticGovernment;
        q("[data-attention-title]").textContent = tr("pcAttentionTitle");
        renderAttention(nation.id);
        q("[data-advanced]").textContent = tr(advanced ? "pcAdvancedClose" : "pcAdvancedOpen");
        q("[data-advanced]").title = tr("pcAdvancedHint");
        q("[data-leave]").textContent = tr("pcRelease");
      }
    }
    if (player) { refreshTarget(); refreshDistrict(); }
  };
  update();
  return update;
}
