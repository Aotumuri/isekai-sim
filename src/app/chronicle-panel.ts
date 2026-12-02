// Renders the world chronicle as a live headline feed for passive observation.
import { createChronicle, filterChronicleByNation, observeChronicle } from "../sim/chronicle";
import { chooseAutoPaceIndex } from "../sim/auto-pace";
import { setSpeedIndex, type SimClock } from "../sim/time";
import { getMapView, selectMapNation } from "../render/map-view-state";
import { formatWorldDate } from "../sim/time";
import type { WorldState } from "../sim/world-state";

/**
 * Attaches a headline feed to the page and returns its per-frame updater.
 *
 * @param root Element that receives the feed.
 * @param world World to observe.
 * @param clock Clock whose speed auto-pace may adjust.
 * @returns A function that refreshes the feed from the current world state.
 */
export function attachChroniclePanel(root: HTMLElement, world: WorldState, clock: SimClock): () => void {
  const chronicle = createChronicle();
  const panel = document.createElement("aside");
  panel.className = "chronicle-panel";
  const list = document.createElement("ol");
  const followLabel = document.createElement("label");
  followLabel.className = "chronicle-follow";
  const followBox = document.createElement("input");
  followBox.type = "checkbox";
  followLabel.append(followBox, " Auto-follow headlines");
  const paceLabel = document.createElement("label");
  paceLabel.className = "chronicle-follow";
  const paceBox = document.createElement("input");
  paceBox.type = "checkbox";
  paceLabel.append(paceBox, " Auto-pace (slow for news, speed through quiet)");
  const filterLabel = document.createElement("label");
  filterLabel.className = "chronicle-follow";
  const filterBox = document.createElement("input");
  filterBox.type = "checkbox";
  filterLabel.append(filterBox, " Selected nation only");
  panel.append(Object.assign(document.createElement("h3"), { textContent: "World Chronicle" }), followLabel, paceLabel, filterLabel, list);
  root.append(panel);
  let renderedVersion = -1;
  let lastObservedTick = -1;
  let lastPacedVersion = 0;
  let renderedFilterKey = "";
  let lastQuietResetTick = 0;
  return () => {
    if (world.time.fastTick !== lastObservedTick) {
      lastObservedTick = world.time.fastTick;
      observeChronicle(world, chronicle);
    }
    if (paceBox.checked && !clock.paused) {
      const hasNewHeadline = chronicle.version !== lastPacedVersion;
      if (hasNewHeadline) { lastPacedVersion = chronicle.version; lastQuietResetTick = world.time.fastTick; }
      const next = chooseAutoPaceIndex({ currentIndex: clock.speedIndex, hasNewHeadline, quietTicks: world.time.fastTick - lastQuietResetTick });
      if (next !== clock.speedIndex) { setSpeedIndex(clock, next); lastQuietResetTick = world.time.fastTick; }
    } else lastPacedVersion = chronicle.version;
    const filterNationId = filterBox.checked ? getMapView(world).selectedNationId ?? null : null;
    const filterKey = `${filterBox.checked}|${filterNationId}`;
    if (chronicle.version === renderedVersion && filterKey === renderedFilterKey) return;
    renderedVersion = chronicle.version;
    renderedFilterKey = filterKey;
    // The newest headline about a nation directs the map when auto-follow is on.
    const newest = chronicle.entries.at(-1);
    if (followBox.checked && newest?.nationId) selectMapNation(world, newest.nationId);
    list.replaceChildren(...filterChronicleByNation(chronicle.entries, filterNationId).slice(-12).reverse().map((entry) => {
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
