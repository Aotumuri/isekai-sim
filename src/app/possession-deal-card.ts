// Builds the possession deck card that trades districts with the selected nation: exchange, demand by ultimatum, or peace terms.
import { getMapView } from "../render/map-view-state";
import { getPlayerNation } from "../sim/player-nation";
import { getNationName } from "../sim/nation-identity";
import { findWar } from "../sim/war-state";
import { EXCHANGE_INFLUENCE_COST } from "../sim/territorial-deals";
import { assessDeal, clearDealBasket, getBasketExchangeIssue, getBasketPeaceIssue, getDealBasket, getDemandIssue, submitDeal, toggleDealDistrict, type DealMode } from "../sim/player-deal";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import type { MessageKey } from "./locales/en";
import { translateSimText } from "./event-translation";
import { districtName } from "./territory-controls";

const EXCHANGE_WHY: Readonly<Record<string, MessageKey>> = {
  unavailable: "pcDealWhyUnavailable", war: "pcDealWhyWar", crisis: "pcWhyCrisis", empty: "pcDealWhyEmpty", pending: "pcDealWhyPending",
  limit: "pcDealWhyLimit", borders: "pcDealWhyBorders", influence: "pcWhyInfluence",
};
const DEMAND_WHY: Readonly<Record<string, MessageKey>> = {
  empty: "pcDealWhyNothingRequested", claim: "pcDealWhyClaim", subject: "pcWhySubject", "at-war": "pcDealWhyWar", protected: "pcWhyProtected", crisis: "pcWhyCrisis",
  cooldown: "pcWhyCooldown", "no-contact": "pcWhyNoContact", weak: "pcWhyWeak", "no-approach": "pcWhyNoApproach", "other-crisis": "pcWhyOtherCrisis", influence: "pcWhyInfluence",
};

/**
 * Attaches the deal card. Districts are added from the district card; this card shows the basket, how the partner sees it, and the send buttons.
 *
 * @param host Element the card is appended to.
 * @param world World the deal is made in.
 * @returns A function that refreshes the card.
 */
export function attachPossessionDealCard(host: HTMLElement, world: WorldState): () => void {
  const card = document.createElement("section");
  card.className = "possession-card possession-deal";
  card.innerHTML = `<h3 data-title></h3><p class="possession-hint" data-help></p>
    <div class="possession-deal-lists"><div><b data-give-title></b><ul data-give></ul></div><div><b data-get-title></b><ul data-get></ul></div></div>
    <p data-value></p><div class="possession-actions" data-actions></div><ul class="possession-why" data-why></ul><p role="status" data-status></p>`;
  host.append(card);
  const q = (selector: string) => card.querySelector<HTMLElement>(selector)!;
  let status = "";
  let shown = "";

  const refresh = () => { shown = ""; update(); };
  const syncPreview = () => {
    const view = getMapView(world);
    const player = getPlayerNation(world);
    const basket = player && view.targetNationId ? getDealBasket(world, view.targetNationId) : undefined;
    view.territoryPreviewIds = basket ? [...basket.offered, ...basket.requested] : [];
    view.revision++;
  };
  const list = (ul: HTMLElement, side: "offered" | "requested", ids: readonly MesoRegionId[], partnerId: string) => {
    ul.replaceChildren(...(ids.length ? ids.map((id) => {
      const li = document.createElement("li");
      const remove = document.createElement("button");
      remove.type = "button"; remove.textContent = "✕"; remove.title = tr("pcDealRemove");
      remove.onclick = () => { toggleDealDistrict(world, partnerId, side, id); syncPreview(); refresh(); };
      li.append(`${districtName(id)} `, remove);
      return li;
    }) : [Object.assign(document.createElement("li"), { textContent: "—" })]));
  };
  const send = (mode: DealMode, partnerId: string) => {
    const player = getPlayerNation(world);
    if (!player) return;
    const result = submitDeal(world, player.nationId, getDealBasket(world, partnerId), mode);
    status = result.ok ? tr(result.code === "peace-signed" ? "pcDealPeaceSigned" : result.code === "peace-sent" ? "pcDealPeaceSent" : "pcDealSent")
      : result.detail ? translateSimText(result.detail) : tr("pcRefused");
    if (result.ok) syncPreview();
    refresh();
  };

  const update = () => {
    const player = getPlayerNation(world);
    const partnerId = getMapView(world).targetNationId;
    if (!player || !partnerId || !world.nations.some((nation) => nation.id === partnerId)) { card.hidden = true; return; }
    const basket = getDealBasket(world, partnerId);
    const key = `${partnerId}:${basket.offered.join(",")}|${basket.requested.join(",")}:${world.wars.length}:${world.territoryVersion}:${Math.floor(world.time.slowTick / 2)}:${status}:${tr("pcDealTitle", "")}`;
    card.hidden = false;
    if (key === shown) return;
    shown = key;
    const atWar = !!findWar(world.wars, player.nationId, partnerId);
    q("[data-title]").textContent = tr(atWar ? "pcDealPeaceTitle" : "pcDealTitle", getNationName(world, partnerId));
    q("[data-help]").textContent = tr(atWar ? "pcDealPeaceHelp" : "pcDealHelp");
    q("[data-give-title]").textContent = tr("pcDealGive");
    q("[data-get-title]").textContent = tr("pcDealGet");
    list(q("[data-give]"), "offered", basket.offered, partnerId);
    list(q("[data-get]"), "requested", basket.requested, partnerId);
    const actions = q("[data-actions]");
    actions.replaceChildren();
    const why: string[] = [];
    const add = (label: MessageKey, mode: DealMode, blocked: boolean, args: readonly (string | number)[] = []) => {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = tr(label, ...args); button.disabled = blocked;
      button.onclick = () => send(mode, partnerId);
      actions.append(button);
    };
    const reason = (map: Readonly<Record<string, MessageKey>>, label: MessageKey, found: { code: string; need?: number; have?: number; days?: number }) =>
      why.push(tr(map[found.code] ?? "pcWhyUnavailable", tr(label), found.need ?? 0, found.have ?? 0, found.days ?? 0));
    if (atWar) {
      const issue = basket.offered.length || basket.requested.length ? getBasketPeaceIssue(world, player.nationId, basket) : null;
      add("pcDealSendPeace", "peace", !!issue);
      if (issue) why.push(translateSimText(issue));
      q("[data-value]").textContent = "";
    } else {
      const exchange = getBasketExchangeIssue(world, player.nationId, basket);
      const demand = getDemandIssue(world, player.nationId, basket);
      add("pcDealSendExchange", "exchange", !!exchange, [EXCHANGE_INFLUENCE_COST]);
      add("pcDealSendDemand", "demand", !!demand);
      if (exchange) reason(EXCHANGE_WHY, "pcDealSendExchangeShort", exchange);
      if (demand) reason(DEMAND_WHY, "pcDealSendDemandShort", demand);
      const value = basket.offered.length || basket.requested.length ? assessDeal(world, player.nationId, basket) : undefined;
      q("[data-value]").textContent = value ? tr(value.likelyAccepted ? "pcDealLikely" : "pcDealUnlikely", value.receives, value.gives) : "";
    }
    const clear = document.createElement("button");
    clear.type = "button"; clear.textContent = tr("pcDealClear");
    clear.onclick = () => { clearDealBasket(world); syncPreview(); refresh(); };
    clear.disabled = !basket.offered.length && !basket.requested.length;
    actions.append(clear);
    q("[data-why]").replaceChildren(...why.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    q("[data-status]").textContent = status;
  };
  return update;
}

/**
 * Adds a district to the deal basket from the district card, choosing the side by owner.
 *
 * @param world World the basket belongs to.
 * @param partnerId The deal partner.
 * @param side Which side of the basket.
 * @param id District to add.
 */
export function addDealDistrict(world: WorldState, partnerId: string, side: "offered" | "requested", id: MesoRegionId): void {
  const basket = getDealBasket(world, partnerId);
  if (!basket[side].includes(id)) toggleDealDistrict(world, partnerId, side, id);
  const view = getMapView(world);
  view.territoryPreviewIds = [...basket.offered, ...basket.requested];
  view.revision++;
}
