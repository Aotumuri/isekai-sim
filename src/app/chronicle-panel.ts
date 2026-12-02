// Renders the world chronicle as a live headline feed for passive observation.
import { createChronicle, observeChronicle } from "../sim/chronicle";
import { selectMapNation } from "../render/map-view-state";
import { formatWorldDate } from "../sim/time";
import type { WorldState } from "../sim/world-state";

/**
 * Attaches a headline feed to the page and returns its per-frame updater.
 *
 * @param root Element that receives the feed.
 * @param world World to observe.
 * @returns A function that refreshes the feed from the current world state.
 */
export function attachChroniclePanel(root: HTMLElement, world: WorldState): () => void {
  const chronicle = createChronicle();
  const panel = document.createElement("aside");
  panel.className = "chronicle-panel";
  const list = document.createElement("ol");
  panel.append(Object.assign(document.createElement("h3"), { textContent: "World Chronicle" }), list);
  root.append(panel);
  let renderedVersion = -1;
  let lastObservedTick = -1;
  return () => {
    if (world.time.fastTick !== lastObservedTick) {
      lastObservedTick = world.time.fastTick;
      observeChronicle(world, chronicle);
    }
    if (chronicle.version === renderedVersion) return;
    renderedVersion = chronicle.version;
    list.replaceChildren(...chronicle.entries.slice(-12).reverse().map((entry) => {
      const item = document.createElement("li");
      item.className = `chronicle-${entry.kind}`;
      if (entry.nationId) {
        const nationId = entry.nationId;
        item.classList.add("chronicle-link");
        item.addEventListener("click", () => selectMapNation(world, nationId));
      }
      item.textContent = `${formatWorldDate(entry.fastTick)} — ${entry.text}`;
      return item;
    }));
  };
}
