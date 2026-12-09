// Renders the world chronicle as a live headline feed for passive observation.
import { FAITH_MAJOR_KINDS } from "../sim/chronicle-faith";
import { COMMERCE_MAJOR_KINDS } from "../sim/commerce-headlines";
import { createChronicle, type Chronicle, formatChronicleText, type ChronicleEntryKind, filterChronicleByNation, observeChronicle } from "../sim/chronicle";
import { tr, formatLocalizedDate, detectUiLanguage, translateHeadline, translateMessage, type MessageKey } from "./i18n";
import { translateEventMessage } from "./event-translation";
import { getChronicleTier } from "./chronicle-tiers";
import { mergeChronicleEntries } from "../sim/chronicle-merge";
import { bindCheckboxPreference } from "./ui-preferences";
import { playChime } from "./chime";
import { chooseAutoPaceIndex } from "../sim/auto-pace";
import { DAYS_PER_FAST_TICK, DAYS_PER_YEAR, setSpeedIndex, type SimClock } from "../sim/time";
import { getMapView, selectMapNation } from "../render/map-view-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";

const TOAST_DURATION_MS = 6000;
/** Fast ticks in one in-world year, used to group same-year headlines. */
const TICKS_PER_YEAR = DAYS_PER_YEAR / DAYS_PER_FAST_TICK;
/** Headline kinds important enough for a banner, a chime and a cinematic shot. */
export const MAJOR_KINDS: ReadonlySet<ChronicleEntryKind> = new Set(["resistance", "climate", "eternal-rivalry", "coup", "famous-battle", "world-war-ended", "war-declared", "capital-fell", "nation-fell", "nation-risen", "century", "new-leader", "revolution", "era-began", "tech-era", "research-first", "wonder-built", "ruler-slain", "cold-war", "personal-union", "world-congress", "bloc-war", "coup", "coup-civil-war", "coalition", "secret-pact-honoured", "pretender-war", "pretender-crowned", "regime-republic", "regime-crown", "federation-formed", "national-unification", "federal-unification", "world-war", "hegemon", ...FAITH_MAJOR_KINDS, ...COMMERCE_MAJOR_KINDS as ChronicleEntryKind[]]);

/**
 * Attaches a headline feed to the page and returns its per-frame updater.
 *
 * @param root Element that receives the feed.
 * @param world World to observe.
 * @param clock Clock whose speed auto-pace may adjust.
 * @param focusNation Optional camera mover called with the nation of each new headline while auto-follow is on.
 * @returns A function that refreshes the feed from the current world state; its `chronicle` property exposes the observed headlines.
 */
export function attachChroniclePanel(root: HTMLElement, world: WorldState, clock: SimClock, focusNation?: (nationId: NationId) => void): (() => void) & { chronicle: Chronicle } {
  const chronicle = createChronicle();
  const language = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);
  const t = (key: MessageKey) => translateMessage(language, key);
  const panel = document.createElement("aside");
  panel.className = "chronicle-panel";
  const list = document.createElement("ol");
  const followLabel = document.createElement("label");
  followLabel.className = "chronicle-follow";
  const followBox = document.createElement("input");
  followBox.type = "checkbox";
  followLabel.append(followBox, t("autoFollow"));
  const paceLabel = document.createElement("label");
  paceLabel.className = "chronicle-follow";
  const paceBox = document.createElement("input");
  paceBox.type = "checkbox";
  paceLabel.append(paceBox, t("autoPace"));
  const filterLabel = document.createElement("label");
  filterLabel.className = "chronicle-follow";
  const filterBox = document.createElement("input");
  filterBox.type = "checkbox";
  filterLabel.append(filterBox, t("selectedOnly"));
  const majorLabel = document.createElement("label");
  majorLabel.className = "chronicle-follow";
  const majorBox = document.createElement("input");
  majorBox.type = "checkbox";
  majorLabel.append(majorBox, t("majorOnly"));
  const chimeLabel = document.createElement("label");
  chimeLabel.className = "chronicle-follow";
  const chimeBox = document.createElement("input");
  chimeBox.type = "checkbox";
  chimeLabel.append(chimeBox, tr("chimeLabel"));
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "chronicle-copy";
  copyButton.textContent = t("copyHistory");
  copyButton.addEventListener("click", () => {
    const text = formatChronicleText(chronicle.entries, (tick) => formatLocalizedDate(language, tick));
    void navigator.clipboard?.writeText(text).then(() => { copyButton.textContent = t("copied"); }, () => { copyButton.textContent = t("copyFailed"); })
      .finally(() => window.setTimeout(() => { copyButton.textContent = t("copyHistory"); }, 1500));
  });
  // The title folds the controls away so the feed can stay small on busy maps.
  const title = Object.assign(document.createElement("h3"), { className: "chronicle-title", textContent: t("chronicleTitle"), title: t("chronicleHint") });
  title.addEventListener("click", () => panel.classList.toggle("chronicle-collapsed"));
  const empty = Object.assign(document.createElement("p"), { className: "panel-hint chronicle-empty", textContent: t("chronicleEmpty") });
  bindCheckboxPreference(followBox, "autoFollow");
  bindCheckboxPreference(paceBox, "autoPace");
  bindCheckboxPreference(filterBox, "selectedOnly");
  bindCheckboxPreference(majorBox, "majorOnly");
  bindCheckboxPreference(chimeBox, "chime");
  // Rarely used controls hide in a fold so the feed leaves more of the map visible.
  const options = document.createElement("details");
  options.className = "chronicle-options";
  options.append(Object.assign(document.createElement("summary"), { textContent: t("chronicleOptions") }), followLabel, paceLabel, chimeLabel, copyButton);
  panel.append(title, filterLabel, majorLabel, options, empty, list);
  root.append(panel);
  const toast = document.createElement("div");
  toast.className = "chronicle-toast";
  root.append(toast);
  let toastTimer: number | undefined;
  let toastedVersion = 0;
  const showToast = (text: string) => {
    toast.textContent = text;
    toast.classList.add("chronicle-toast-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("chronicle-toast-visible"), TOAST_DURATION_MS);
  };
  let renderedVersion = -1;
  let lastObservedTick = -1;
  let lastPacedVersion = 0;
  let renderedFilterKey = "";
  let lastQuietResetTick = 0;
  const update = () => {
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
    const filterKey = `${filterBox.checked}|${filterNationId}|${majorBox.checked}`;
    if (chronicle.version !== toastedVersion) {
      // Only the newest major headline is announced so a burst never queues banners.
      const fresh = chronicle.entries.slice(-(chronicle.version - toastedVersion)).filter((entry) => MAJOR_KINDS.has(entry.kind));
      toastedVersion = chronicle.version;
      const major = fresh.at(-1);
      if (major) {
        showToast(translateHeadline(language, major.kind, major.names, translateEventMessage(language, major.text)));
        if (chimeBox.checked) playChime(major.kind === "war-declared" || major.kind === "capital-fell" || major.kind === "nation-fell");
      }
    }
    if (chronicle.version === renderedVersion && filterKey === renderedFilterKey) return;
    renderedVersion = chronicle.version;
    renderedFilterKey = filterKey;
    // The newest headline about a nation directs the map when auto-follow is on.
    const newest = chronicle.entries.at(-1);
    if (followBox.checked && newest?.nationId) { selectMapNation(world, newest.nationId); focusNation?.(newest.nationId); }
    const candidates = filterChronicleByNation(chronicle.entries, filterNationId).slice(-80).reverse()
      .filter((entry) => !majorBox.checked || getChronicleTier(entry.kind, MAJOR_KINDS) === 3);
    const visible = mergeChronicleEntries(candidates, TICKS_PER_YEAR).slice(0, 12);
    empty.hidden = visible.length > 0;
    list.replaceChildren(...visible.map(({ entry, folded }) => {
      const item = document.createElement("li");
      item.className = `chronicle-${entry.kind} chronicle-tier-${getChronicleTier(entry.kind, MAJOR_KINDS)}`;
      if (entry.nationId) {
        const nationId = entry.nationId;
        item.classList.add("chronicle-link");
        item.addEventListener("click", () => selectMapNation(world, nationId));
      }
      item.textContent = `${formatLocalizedDate(language, entry.fastTick)} — ${translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text))}${folded ? translateMessage(language, "chronicleMore").replace("{0}", String(folded)) : ""}`;
      return item;
    }));
  };
  return Object.assign(update, { chronicle });
}
