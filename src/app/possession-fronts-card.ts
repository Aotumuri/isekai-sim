// Builds the possession deck card that commands every war at once: one row per enemy front with stance, commitment and peace.
import { offerPeace } from "../sim/diplomatic-peace";
import { getNationName } from "../sim/nation-identity";
import { getPlayerNation } from "../sim/player-nation";
import { FRONT_COMMITMENTS, getFrontEnemies, getPlayerFront, offerCeasefireEverywhere, setPlayerFront } from "../sim/player-fronts";
import { getFrontCssColor } from "../render/front-colors";
import { selectMapNation } from "../render/map-view-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import { getThrustOdds } from "../sim/player-offensive";
import { getPlayerWarSummaries } from "../sim/player-war-summary";
import { districtName } from "./territory-controls";

/**
 * Attaches the fronts card. Each war is a front: the player sets defend or offensive and how much of the army may march.
 *
 * @param host Element the card is appended to.
 * @param world World the orders are issued in.
 * @returns A function that refreshes the card.
 */
export function attachPossessionFrontsCard(host: HTMLElement, world: WorldState): () => void {
  const card = document.createElement("section");
  card.className = "possession-card possession-fronts";
  card.innerHTML = `<h3 data-title></h3><div data-rows></div>
    <div class="possession-actions" data-bulk><button type="button" data-all-offensive></button><button type="button" data-all-defend></button><button type="button" data-all-peace></button></div>
    <label><input type="checkbox" data-auto-ceasefire> <span data-auto-label></span></label>
    <p class="possession-hint" data-hint></p><p role="status" data-status></p>`;
  host.append(card);
  const q = <T extends HTMLElement>(selector: string) => card.querySelector<T>(selector)!;
  let status = "";
  let shown = "";

  const refresh = () => { shown = ""; update(); };
  const setAll = (stance: "defend" | "offensive") => {
    const player = getPlayerNation(world);
    if (player) for (const enemy of getFrontEnemies(world, player)) setPlayerFront(world, enemy, stance);
    refresh();
  };
  q("[data-all-offensive]").onclick = () => setAll("offensive");
  q("[data-all-defend]").onclick = () => setAll("defend");
  q("[data-all-peace]").onclick = () => { status = tr(offerCeasefireEverywhere(world) ? "pcFrontPeaceSent" : "pcPeaceRefused"); refresh(); };
  q<HTMLInputElement>("[data-auto-ceasefire]").onchange = (event) => {
    const player = getPlayerNation(world);
    if (player) player.autoCeasefire = (event.target as HTMLInputElement).checked;
    refresh();
  };

  const buildRow = (enemy: NationId, index: number): HTMLElement => {
    const player = getPlayerNation(world)!;
    const front = getPlayerFront(player, enemy);
    const row = document.createElement("div");
    row.className = "possession-front-row";
    const name = document.createElement("button");
    name.type = "button";
    name.className = "possession-front-name";
    name.textContent = getNationName(world, enemy);
    name.style.borderLeft = `6px solid ${getFrontCssColor(index)}`;
    name.title = tr("pcFrontColorHint");
    name.onclick = () => selectMapNation(world, enemy);
    const stance = document.createElement("button");
    stance.type = "button";
    stance.textContent = tr(front.stance === "offensive" ? "pcFrontOffensive" : "pcFrontDefend");
    stance.classList.toggle("possession-front-active", front.stance === "offensive");
    stance.onclick = () => { setPlayerFront(world, enemy, front.stance === "offensive" ? "defend" : "offensive"); refresh(); };
    const share = document.createElement("select");
    share.title = tr("pcFrontCommitment");
    for (const value of FRONT_COMMITMENTS) {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = `${Math.round(value * 100)}%`;
      option.selected = Math.abs(front.commitment - value) < 0.01;
      share.append(option);
    }
    share.disabled = front.stance !== "offensive";
    share.onchange = () => { setPlayerFront(world, enemy, front.stance, Number(share.value)); refresh(); };
    const peace = document.createElement("button");
    peace.type = "button";
    peace.textContent = tr("pcFrontPeace");
    peace.onclick = () => { status = tr(offerPeace(world, player.nationId, enemy) ? "pcPeaceSent" : "pcPeaceRefused"); refresh(); };
    const terms = document.createElement("button");
    terms.type = "button";
    terms.textContent = "…";
    terms.title = tr("pcFrontTermsHint");
    terms.onclick = () => { selectMapNation(world, enemy); refresh(); };
    row.append(name, stance, share, peace, terms);
    const stats = Object.assign(document.createElement("p"), { className: "possession-front-focus", title: tr("pcWarStatusHint") });
    stats.dataset.stats = enemy;
    row.append(stats);
    if (front.stance === "offensive") {
      const focus = Object.assign(document.createElement("p"), { className: "possession-front-focus", title: tr("pcFrontThrustHint") });
      focus.dataset.focus = enemy;
      row.append(focus);
    }
    return row;
  };

  /** Rewrites the live war and thrust lines in place, so the row's controls are never rebuilt under the pointer. */
  const updateLiveText = (player: NonNullable<ReturnType<typeof getPlayerNation>>) => {
    const summaries = getPlayerWarSummaries(world);
    for (const stats of card.querySelectorAll<HTMLElement>("[data-stats]")) {
      const summary = summaries.find((item) => item.enemyId === stats.dataset.stats);
      const text = !summary ? "" : tr("pcWarStatus", summary.weHold, summary.theyHold,
        summary.trendDays > 0 && summary.trend !== 0 ? tr("pcWarTrend", summary.trend > 0 ? "+" : "−", Math.abs(summary.trend), summary.trendDays) : "",
        Math.round(summary.ourLosses).toLocaleString(), Math.round(summary.theirLosses).toLocaleString(),
        Math.round(summary.theirCollapse * 100), Math.round(summary.ourCollapse * 100));
      if (stats.textContent !== text) stats.textContent = text;
      stats.hidden = text === "";
    }
    for (const focus of card.querySelectorAll<HTMLElement>("[data-focus]")) {
      const enemy = focus.dataset.focus as NationId;
      const front = getPlayerFront(player, enemy);
      const odds = getThrustOdds(world, player, front, enemy);
      const text = front.thrust && odds
        ? tr("pcFrontThrust", districtName(front.thrust.targetId), odds.ratio >= 10 ? "10+" : odds.ratio.toFixed(1), tr(front.thrust.phase === "assemble" ? "pcFrontThrustAssemble" : "pcFrontThrustAttack"))
        : tr("pcFrontNoThrust");
      if (focus.textContent !== text) focus.textContent = text;
    }
  };

  const update = () => {
    const player = getPlayerNation(world);
    if (!player) return;
    const enemies = getFrontEnemies(world, player);
    const key = `${enemies.map((enemy) => `${enemy}:${getPlayerFront(player, enemy).stance}:${getPlayerFront(player, enemy).commitment}`).join(",")}:${player.autoCeasefire}:${status}:${tr("pcFrontsTitle")}`;
    if (key === shown) { updateLiveText(player); return; }
    shown = key;
    q("[data-title]").textContent = tr("pcFrontsTitle");
    q("[data-rows]").replaceChildren(...(enemies.length ? enemies.map(buildRow)
      : [Object.assign(document.createElement("p"), { textContent: tr("pcAttentionNone") })]));
    q("[data-bulk]").hidden = enemies.length === 0;
    q("[data-all-offensive]").textContent = tr("pcFrontAllOffensive");
    q("[data-all-defend]").textContent = tr("pcFrontAllDefend");
    q("[data-all-peace]").textContent = tr("pcFrontAllPeace");
    q("[data-auto-label]").textContent = tr("pcFrontAutoCeasefire");
    q<HTMLInputElement>("[data-auto-ceasefire]").checked = player.autoCeasefire === true;
    q("[data-hint]").textContent = tr("pcFrontsHint");
    q("[data-status]").textContent = status;
    updateLiveText(player);
  };
  return update;
}
