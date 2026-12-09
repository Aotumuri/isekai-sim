// Renders the rankings tab of the society drawer: one compact leaderboard card per category.
import { tr, type MessageKey } from "./i18n";
import { getNationRankings, type RankingCategory } from "../sim/nation-rankings";
import { getNationColor } from "../render/nation-color";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";

const ROW_COUNT = 5;
const REFRESH_INTERVAL_TICKS = 5;
const MEDALS = ["🥇", "🥈", "🥉"] as const;

const TITLE_KEYS: Readonly<Record<RankingCategory, MessageKey>> = {
  technology: "rkTechnology", territory: "rkTerritory", population: "rkPopulation", military: "rkMilitary",
  treasury: "rkTreasury", wonders: "rkWonders", dynasty: "rkDynasty", religion: "rkReligion",
};
const VALUE_KEYS: Readonly<Record<RankingCategory, MessageKey>> = {
  technology: "rkValueTechnology", territory: "rkValueTerritory", population: "rkValuePopulation", military: "rkValueMilitary",
  treasury: "rkValueTreasury", wonders: "rkValueWonders", dynasty: "rkValueDynasty", religion: "rkValueReligion",
};
const HINT_KEYS: Readonly<Record<RankingCategory, MessageKey>> = {
  technology: "rkHintTechnology", territory: "rkHintTerritory", population: "rkHintPopulation", military: "rkHintMilitary",
  treasury: "rkHintTreasury", wonders: "rkHintWonders", dynasty: "rkHintDynasty", religion: "rkHintReligion",
};

/**
 * Fills the rankings pane and returns its refresher.
 *
 * @param root Element that receives the leaderboards.
 * @param world World to read.
 * @returns A function that redraws the leaderboards when enough world time has passed, or when forced.
 */
export function attachRankingTab(root: HTMLElement, world: WorldState): (force?: boolean) => void {
  let lastTick = -Infinity;
  let lastLanguageTitle = "";
  return (force = false) => {
    const title = tr("rkTechnology");
    if (!force && title === lastLanguageTitle && Math.abs(world.time.fastTick - lastTick) < REFRESH_INTERVAL_TICKS) return;
    lastTick = world.time.fastTick;
    lastLanguageTitle = title;
    const cards = getNationRankings(world, ROW_COUNT).map((ranking) => {
      const card = document.createElement("section");
      card.className = "ranking-card";
      const heading = Object.assign(document.createElement("h2"), { textContent: tr(TITLE_KEYS[ranking.category]), title: tr(HINT_KEYS[ranking.category]) });
      const list = document.createElement("ol");
      const top = ranking.entries[0]?.value ?? 1;
      ranking.entries.forEach((entry, index) => {
        const row = document.createElement("li");
        const color = entry.nationId ? `#${getNationColor(entry.nationId, world).toString(16).padStart(6, "0")}` : "#8aa4c4";
        row.style.setProperty("--bar-color", color);
        row.style.setProperty("--bar-share", `${Math.max(4, Math.round((entry.value / top) * 100))}%`);
        const rank = Object.assign(document.createElement("span"), { className: "ranking-rank", textContent: MEDALS[index] ?? String(index + 1) });
        const name = Object.assign(document.createElement("span"), { className: "ranking-name", textContent: entry.name });
        const value = Object.assign(document.createElement("span"), { className: "ranking-value", textContent: tr(VALUE_KEYS[ranking.category], entry.value.toLocaleString()) });
        row.append(rank, name, value);
        const nationId = entry.nationId;
        if (nationId) {
          row.classList.add("ranking-clickable");
          row.addEventListener("click", () => selectMapNation(world, nationId));
        }
        list.append(row);
      });
      if (!ranking.entries.length) list.append(Object.assign(document.createElement("li"), { className: "ranking-empty", textContent: tr("rkNone") }));
      card.append(heading, list);
      return card;
    });
    root.replaceChildren(Object.assign(document.createElement("p"), { className: "society-note", textContent: tr("rkNote") }), ...cards);
  };
}
