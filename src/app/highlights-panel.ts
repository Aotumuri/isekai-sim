// Shows a collapsible reel of the most memorable moments of the world's history, newest first.
import type { Chronicle } from "../sim/chronicle";
import type { NationId } from "../worldgen/nation";
import { translateEventMessage } from "./event-translation";
import { formatLocalizedDate, getUiLanguage, tr, translateHeadline } from "./i18n";
import type { WorldState } from "../sim/world-state";

/** Most moments listed at once. */
const SHOWN = 12;

/**
 * Attaches the highlights panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World whose clock drives refreshes.
 * @param chronicle Chronicle whose highlight reel is shown.
 * @param focusNation Moves the camera to a nation when its moment is clicked.
 * @returns A function that redraws the list when a new highlight arrives.
 */
export function attachHighlightsPanel(root: HTMLElement, world: WorldState, chronicle: Chronicle, focusNation?: (id: NationId) => void): () => void {
  const panel = document.createElement("aside");
  panel.className = "ranking-panel records-panel records-collapsed highlights-panel";
  const title = Object.assign(document.createElement("h3"), { className: "chronicle-title", textContent: tr("hlTitle"), title: tr("hlHint") });
  title.addEventListener("click", () => panel.classList.toggle("records-collapsed"));
  const list = document.createElement("ul");
  list.className = "records-list";
  panel.append(title, list);
  root.append(panel);
  let shown = -1;
  return () => {
    const highlights = chronicle.highlights ?? [];
    if (highlights.length === shown) return;
    shown = highlights.length;
    const language = getUiLanguage();
    list.replaceChildren(...(highlights.length ? highlights.slice(-SHOWN).reverse().map((entry) => {
      const item = document.createElement("li");
      item.textContent = `${formatLocalizedDate(language, entry.fastTick)} — ${translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text))}`;
      if (entry.nationId) {
        const id = entry.nationId;
        item.classList.add("chronicle-link");
        item.addEventListener("click", () => focusNation?.(id));
      }
      return item;
    }) : [Object.assign(document.createElement("li"), { textContent: tr("hlEmpty") })]));
  };
}
