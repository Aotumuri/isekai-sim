// Builds the possession deck card that lists proposals addressed to the player and lets them answer with one click.
import { getDiplomacyState } from "../sim/diplomacy";
import { respondToCrisis } from "../sim/diplomatic-crises";
import { getNationName } from "../sim/nation-identity";
import { getPlayerNation } from "../sim/player-nation";
import { getTerritorialDeals, respondToTerritorialOffer, withdrawTerritorialOffer } from "../sim/territorial-deals";
import { acceptPeaceOffer, getWarNegotiation, type PeaceTerms } from "../sim/war-negotiations";
import { remainingDaysUntilSlowTick } from "../sim/time";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import type { MessageKey } from "./locales/en";
import { districtName } from "./territory-controls";

/**
 * Attaches the inbox card: enemy peace offers, ultimatums, and territory proposals, each with its answer buttons.
 *
 * @param host Element the card is appended to.
 * @param world World the answers are applied to.
 * @returns A function that refreshes the card.
 */
export function attachPossessionInboxCard(host: HTMLElement, world: WorldState): () => void {
  const card = document.createElement("section");
  card.className = "possession-card possession-inbox";
  card.innerHTML = `<h3 data-title></h3><div data-rows></div><p role="status" data-status></p>`;
  host.append(card);
  const q = (selector: string) => card.querySelector<HTMLElement>(selector)!;
  let status = "";
  let shown = "";
  let armedPeace = "";
  const refresh = () => { shown = ""; update(); };

  const row = (text: string, buttons: readonly [MessageKey, () => void, boolean?][]) => {
    const element = document.createElement("div");
    element.className = "possession-inbox-row";
    element.append(Object.assign(document.createElement("p"), { textContent: text }));
    const actions = document.createElement("div");
    actions.className = "possession-actions";
    for (const [label, run, disabled] of buttons) {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = tr(label); button.disabled = disabled === true;
      button.onclick = () => { run(); refresh(); };
      actions.append(button);
    }
    element.append(actions);
    return element;
  };
  const names = (ids: readonly string[]) => (ids.length ? `${ids.slice(0, 3).map((id) => districtName(id as never)).join(", ")}${ids.length > 3 ? ` +${ids.length - 3}` : ""}` : "—");
  const describeTerms = (terms: PeaceTerms) => tr("pcInboxTerms", names(terms.demandedRegionIds), names(terms.offeredRegionIds), terms.demandedWeapons - terms.offeredWeapons);

  const update = () => {
    const player = getPlayerNation(world);
    if (!player) return;
    const me = player.nationId;
    const rows: HTMLElement[] = [];
    // Peace offers from enemies we are at war with.
    for (const war of world.wars) {
      if (war.nationAId !== me && war.nationBId !== me) continue;
      const enemy = war.nationAId === me ? war.nationBId : war.nationAId;
      const offer = getWarNegotiation(world, war).offers.get(enemy);
      if (!offer || offer.source === "opening") continue;
      const harmless = !offer.terms.demandedRegionIds.length && offer.terms.demandedWeapons <= offer.terms.offeredWeapons && !offer.terms.puppetTarget && !offer.terms.partition;
      const armedKey = `${enemy}:${offer.revision}`;
      const armed = armedPeace === armedKey;
      rows.push(row(tr("pcInboxPeace", getNationName(world, enemy), describeTerms(offer.terms)) + (!harmless && armed ? ` ${tr("pcInboxHarshWarn")}` : ""),
        [[harmless || armed ? "pcInboxAccept" : "pcInboxAcceptHarsh", () => {
          if (!harmless && !armed) { armedPeace = armedKey; return; }
          armedPeace = ""; status = tr(acceptPeaceOffer(world, me, enemy, offer.revision) ? "pcPeaceAccepted" : "pcRefused");
        }]]));
      if (!harmless) rows[rows.length - 1]!.classList.add("possession-inbox-harsh");
    }
    // Ultimatums aimed at the player.
    for (const relation of getDiplomacyState(world).relations.values()) {
      const crisis = relation.crisis;
      if (!crisis || (relation.nationAId !== me && relation.nationBId !== me) || crisis.aggressorId === me) continue;
      const other = crisis.aggressorId;
      const days = Math.max(0, Math.ceil(remainingDaysUntilSlowTick(world.time.fastTick, crisis.deadlineSlowTick)));
      const what = crisis.regionIds?.length ? names(crisis.regionIds) : tr("pcInboxTribute");
      rows.push(row(tr("pcInboxUltimatum", getNationName(world, other), what, days), [
        ["pcInboxConcede", () => { status = tr(respondToCrisis(world, me, other, "concede") ? "pcDone" : "pcRefused"); }],
        ["pcInboxNegotiate", () => { status = tr(respondToCrisis(world, me, other, "negotiate") ? "pcDone" : "pcRefused"); }],
        ["pcInboxReject", () => { respondToCrisis(world, me, other, "reject"); status = tr("pcInboxRejected"); }],
      ]));
    }
    // Territory proposals in either direction.
    for (const offer of getTerritorialDeals(world).offers) {
      if (offer.status !== "pending") continue;
      if (offer.targetId === me) {
        rows.push(row(tr("pcInboxExchange", getNationName(world, offer.proposerId), names(offer.offered), names(offer.requested)), [
          ["pcInboxAccept", () => { status = tr(respondToTerritorialOffer(world, me, offer.id, true) ? "pcDone" : "pcRefused"); }],
          ["pcInboxDecline", () => { status = tr(respondToTerritorialOffer(world, me, offer.id, false) ? "pcDone" : "pcRefused"); }],
        ]));
      } else if (offer.proposerId === me) {
        rows.push(row(tr("pcInboxMyExchange", getNationName(world, offer.targetId), Math.max(0, Math.ceil(remainingDaysUntilSlowTick(world.time.fastTick, offer.expiresAtSlowTick)))), [
          ["pcInboxWithdraw", () => { withdrawTerritorialOffer(world, me, offer.id); status = ""; }],
        ]));
      }
    }
    const key = `${armedPeace}:${rows.map((element) => element.textContent).join("|")}:${status}:${tr("pcInboxTitle")}`;
    card.hidden = rows.length === 0;
    if (key === shown) return;
    shown = key;
    q("[data-title]").textContent = tr("pcInboxTitle");
    q("[data-rows]").replaceChildren(...rows);
    q("[data-status]").textContent = status;
  };
  return update;
}
