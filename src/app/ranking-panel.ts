// Shows the largest nations as live bars so shifts in power are visible at a glance.
import { detectUiLanguage, translateMessage, type MessageKey } from "./i18n";
import { getGovernmentForm, type GovernmentForm } from "../sim/government-forms";
import { getLandRanking } from "../sim/land-ranking";
import { getNationColor } from "../render/nation-color";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";

const FORM_KEYS: Readonly<Record<GovernmentForm, MessageKey>> = { kingdom: "poFormKingdom", empire: "poFormEmpire", republic: "poFormRepublic", theocracy: "poFormTheocracy", federation: "poFormFederation" };
const ROW_COUNT = 5;
const REFRESH_INTERVAL_TICKS = 5;

/**
 * Attaches the land ranking panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to read.
 * @returns A function that refreshes the ranking when enough world time has passed.
 */
export function attachRankingPanel(root: HTMLElement, world: WorldState): () => void {
  const panel = document.createElement("aside");
  panel.className = "ranking-panel";
  const list = document.createElement("ol");
  const language = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);
  const hint = Object.assign(document.createElement("p"), { className: "panel-hint", textContent: translateMessage(language, "rankingHint") });
  panel.append(Object.assign(document.createElement("h3"), { textContent: translateMessage(language, "rankingTitle") }), hint, list);
  root.append(panel);
  let lastRefreshTick = -Infinity;
  return () => {
    if (Math.abs(world.time.fastTick - lastRefreshTick) < REFRESH_INTERVAL_TICKS) return;
    lastRefreshTick = world.time.fastTick;
    const entries = getLandRanking(world, ROW_COUNT);
    list.replaceChildren(...entries.map((entry) => {
      const item = document.createElement("li");
      const bar = document.createElement("span");
      bar.className = "ranking-bar";
      bar.style.width = `${Math.round(entry.share * 100)}%`;
      bar.style.background = `#${getNationColor(entry.nationId, world).toString(16).padStart(6, "0")}`;
      const label = document.createElement("span");
      label.className = "ranking-label";
      const nation = world.nations.find((item) => item.id === entry.nationId);
      const wonders = nation?.wonders?.length ?? 0;
      if (nation?.ruler) item.title = `${translateMessage(language, FORM_KEYS[getGovernmentForm(world, nation)])} · ${translateMessage(language, "poRuler")} ${nation.ruler.name}`;
      // One star per completed wonder.
      label.textContent = `${entry.name} · ${Math.round(entry.share * 100)}%${wonders ? ` ${"★".repeat(Math.min(wonders, 6))}` : ""}`;
      item.append(bar, label);
      item.addEventListener("click", () => selectMapNation(world, entry.nationId));
      return item;
    }));
  };
}
