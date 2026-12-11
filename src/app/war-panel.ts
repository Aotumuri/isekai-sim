// Lists ongoing wars so conflicts are visible without reading the chronicle.
import { detectUiLanguage, tr, translateMessage, translateWarCause } from "./i18n";
import { getWarList } from "../sim/war-list";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";

const ROW_COUNT = 4;
const REFRESH_INTERVAL_TICKS = 5;

/**
 * Attaches the ongoing-wars panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to read.
 * @returns A function that refreshes the list when enough world time has passed.
 */
export function attachWarPanel(root: HTMLElement, world: WorldState): () => void {
  const language = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);
  const panel = document.createElement("aside");
  panel.className = "war-panel";
  const list = document.createElement("ol");
  const empty = Object.assign(document.createElement("p"), { className: "panel-hint", textContent: translateMessage(language, "warsEmpty") });
  panel.append(Object.assign(document.createElement("h3"), { textContent: translateMessage(language, "warsTitle") }), empty, list);
  root.append(panel);
  let lastRefreshTick = -Infinity;
  return () => {
    if (Math.abs(world.time.fastTick - lastRefreshTick) < REFRESH_INTERVAL_TICKS) return;
    lastRefreshTick = world.time.fastTick;
    const entries = getWarList(world, ROW_COUNT);
    empty.hidden = entries.length > 0;
    list.replaceChildren(...entries.map((entry) => {
      const item = document.createElement("li");
      item.textContent = `${entry.aggressorName} ⚔ ${entry.defenderName} · ${entry.durationDays}${translateMessage(language, "daysSuffix")}${entry.aggressorHoldings || entry.defenderHoldings ? ` · +${entry.aggressorHoldings}/−${entry.defenderHoldings}` : ""}`;
      const cause = entry.cause ? translateWarCause(language, entry.cause) : undefined;
      const hint = entry.aggressorHoldings || entry.defenderHoldings ? tr("warHoldingsHint", entry.aggressorHoldings, entry.defenderHoldings) : "";
      if (entry.nominalAllyWars) item.textContent += ` · ${tr("warNominalAllies", entry.nominalAllyWars)}`;
      const allies = entry.nominalAllyWars ? tr("warNominalAlliesHint", entry.nominalAllyWars) : "";
      item.title = [cause, hint, allies].filter(Boolean).join("\n");
      item.addEventListener("click", () => selectMapNation(world, entry.aggressorId));
      return item;
    }));
  };
}
