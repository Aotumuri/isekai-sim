// Cinematic spectator camera: tours fronts, threatened capitals and fresh headlines on its own, with a caption.
import type { Chronicle, ChronicleEntry } from "../sim/chronicle";
import type { WorldState } from "../sim/world-state";
import { chooseTourShot, createShotHistory, rememberShot, type CinemaShot } from "../render/cinema-shots";
import { createCameraMover, getNationBounds, type NationBounds } from "../render/view/camera-focus";
import { getLandRanking } from "../sim/land-ranking";
import { getNationName } from "../sim/nation-identity";
import type { Renderer } from "../render/renderer";
import { CARD_SLOW_OFF_CLASS, IDLE_IMMERSIVE_CLASS, TITLE_CARDS_OFF_CLASS } from "./spectator-options";
import { CINEMA_HEADLINE_KINDS } from "./spectator-kinds";
import { translateEventMessage } from "./event-translation";
import { setSpeedIndex, type SimClock } from "../sim/time";
import { getUiLanguage, translateHeadline, tr } from "./i18n";
import { loadPreference, savePreference } from "./ui-preferences";

/** Milliseconds a tour shot stays before the next one. */
const SHOT_DWELL_MS = 15000;
/** Milliseconds a headline shot stays. */
const HEADLINE_DWELL_MS = 12000;
/** Least time a shot stays before a headline may interrupt it. */
const MIN_DWELL_MS = 5000;
/** Milliseconds of the camera glide into a shot. */
const GLIDE_MS = 3200;
/** Milliseconds the tour pauses after the viewer moves the map by hand. */
const MANUAL_PAUSE_MS = 25000;
/** Momentum beyond which the caption says who is gaining ground. */
const ADVANCE_THRESHOLD = 0.2;
/** Largest zoom a cinematic shot may use. */
const SHOT_MAX_SCALE = 2.2;
/** Slow push-in applied while a shot is held. */
const PUSH_IN = 1.1;
/** Slow pull-out applied to every other shot for variety. */
const PULL_OUT = 0.92;

/** Milliseconds without any input after which the tour starts by itself, when allowed. */
const IDLE_START_MS = 90000;

/** Milliseconds a title card stays on screen. */
const TITLE_CARD_MS = 5500;
/** Headline kinds announced with a full title card while the cinematic camera runs. */
const TITLE_CARD_KINDS: ReadonlySet<string> = new Set(["era-began", "tech-era", "world-war", "nation-fell", "hegemon"]);
/** Fastest speed index kept while a title card is on screen, so the moment can sink in. */
const CARD_SPEED_INDEX = 2;
/** Every how many years the year-end recap gets a title card. */
const RECAP_EVERY_YEARS = 10;

/** Handle returned by attachCinemaMode. */
export interface CinemaMode {
  /** Advances the tour; call once per frame. */
  update: (nowMs: number) => void;
  /** Caption element, so the layout can keep it clear of other docks. */
  caption: HTMLElement;
  /** Title card element, kept clear of other docks like the caption. */
  card: HTMLElement;
  /** Tells whether the tour is running. */
  isActive: () => boolean;
}

/**
 * Attaches the cinema toggle (button and V key) and the caption.
 *
 * @param host Top bar element that receives the toggle button.
 * @param root Element that receives the caption.
 * @param renderer Renderer whose camera is moved.
 * @param world World to read.
 * @param chronicle Headlines to react to.
 * @param minScale Smallest scale the camera may use.
 * @param clock Clock slowed down while a title card is on screen.
 * @returns The per-frame updater and the caption element.
 */
export function attachCinemaMode(host: HTMLElement, root: HTMLElement, renderer: Renderer, world: WorldState, chronicle: Chronicle, minScale: number, clock?: SimClock): CinemaMode {
  const language = getUiLanguage();
  const move = createCameraMover(renderer, minScale);
  const history = createShotHistory();
  const caption = Object.assign(document.createElement("div"), { className: "cinema-caption", role: "status" });
  const card = Object.assign(document.createElement("div"), { className: "cinema-title-card", role: "status" });
  root.append(caption, card);
  let cardTimer: number | undefined;
  let restoreSpeed: number | null = null;
  const showCard = (entry: ChronicleEntry): void => {
    if (document.body.classList.contains(TITLE_CARDS_OFF_CLASS)) return;
    card.textContent = translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text));
    card.dataset.kind = entry.kind;
    card.classList.add("cinema-title-card-visible");
    document.body.classList.add("cinema-card-on");
    window.clearTimeout(cardTimer);
    // Slow the world down for the length of the card, then give the viewer's speed back unless it was changed meanwhile.
    if (clock && !document.body.classList.contains(CARD_SLOW_OFF_CLASS) && clock.speedIndex > CARD_SPEED_INDEX && restoreSpeed === null) {
      restoreSpeed = clock.speedIndex;
      setSpeedIndex(clock, CARD_SPEED_INDEX);
    }
    cardTimer = window.setTimeout(() => {
      card.classList.remove("cinema-title-card-visible");
      document.body.classList.remove("cinema-card-on");
      if (clock && restoreSpeed !== null && clock.speedIndex === CARD_SPEED_INDEX) setSpeedIndex(clock, restoreSpeed);
      restoreSpeed = null;
    }, TITLE_CARD_MS);
  };
  const button = Object.assign(document.createElement("button"), { type: "button", className: "cinema-toggle", title: tr("cinemaTitle"), innerHTML: `${tr("cinemaButton")} <kbd>V</kbd>` });
  host.querySelector(".top-bar-spacer")?.after(button);
  let active = loadPreference("cinema", false);
  let nextShotAt = 0;
  let shotStartedAt = 0;
  let driftAt = Infinity;
  let pullOut = false;
  let heldBox: NationBounds | null = null;
  let pausedUntil = 0;
  let seenVersion = chronicle.version;
  let pendingHeadline: ChronicleEntry | null = null;
  let startedByIdle = false;
  let enteredImmersive = false;
  let lastInputAt = performance.now();

  const toggleImmersive = (): void => { document.querySelector<HTMLButtonElement>(".immersive-toggle")?.click(); };
  const apply = (): void => {
    document.body.classList.toggle("cinema-on", active);
    button.classList.toggle("cinema-active", active);
    button.setAttribute("aria-pressed", String(active));
    if (!active) { caption.classList.remove("cinema-caption-visible"); card.classList.remove("cinema-title-card-visible"); document.body.classList.remove("cinema-card-on"); }
    nextShotAt = 0;
    pendingHeadline = null;
    seenVersion = chronicle.version;
  };
  const toggle = (): void => { active = !active; startedByIdle = false; savePreference("cinema", active); apply(); };
  button.addEventListener("click", toggle);
  window.addEventListener("keydown", (event) => {
    if (event.code !== "KeyV" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea"))) return;
    toggle();
  });
  // Moving the map by hand hands control back to the viewer for a while.
  const view = renderer.app.view as HTMLCanvasElement;
  const takeOver = (): void => { pausedUntil = performance.now() + MANUAL_PAUSE_MS; };
  // Any input ends a tour that started on its own, and restarts the idle timer.
  const noteInput = (): void => {
    lastInputAt = performance.now();
    if (startedByIdle) {
      startedByIdle = false;
      active = false;
      apply();
      if (enteredImmersive) { enteredImmersive = false; toggleImmersive(); }
    }
  };
  window.addEventListener("pointerdown", (event) => {
    // A press on the panel toggle itself already decides the panel state.
    if (event.target instanceof HTMLElement && event.target.closest(".immersive-toggle")) enteredImmersive = false;
    noteInput();
  });
  window.addEventListener("wheel", noteInput, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyH") enteredImmersive = false;
    if (event.code !== "KeyV") noteInput();
    // N skips to the next shot.
    if (event.code === "KeyN" && active && !event.repeat && !(event.target instanceof HTMLElement && event.target.closest("input,select,textarea"))) { nextShotAt = 0; pausedUntil = 0; }
  });
  view.addEventListener("pointerdown", takeOver);
  view.addEventListener("wheel", takeOver, { passive: true });
  apply();

  const name = (id: ChronicleEntry["nationIds"][number]): string => getNationName(world, id, "short");
  const describe = (shot: CinemaShot, entry?: ChronicleEntry): string => {
    switch (shot.kind) {
      case "headline": return entry ? translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text)) : "";
      case "front": {
        const [attacker, defender] = [name(shot.nationIds[0]!), name(shot.nationIds[1]!)];
        const momentum = shot.momentum ?? 0;
        if (momentum > ADVANCE_THRESHOLD) return tr("cinemaFrontAdvance", attacker, defender);
        if (momentum < -ADVANCE_THRESHOLD) return tr("cinemaFrontHolds", attacker, defender);
        return tr("cinemaFront", attacker, defender);
      }
      case "capital": return tr("cinemaCapital", name(shot.nationIds[0]!));
      case "army": return tr("cinemaArmy", name(shot.nationIds[0]!));
      case "fleet": return tr("cinemaFleet", name(shot.nationIds[0]!));
      case "spotlight": return tr("cinemaSpotlight", name(shot.nationIds[0]!));
      case "giant": return tr("cinemaGiant", name(shot.nationIds[0]!));
      default: return tr("cinemaOverview");
    }
  };
  /** A second line about the nation in focus: its share of the world's land and its rank. */
  const describeStats = (shot: CinemaShot): string => {
    if (shot.kind !== "giant" && shot.kind !== "spotlight") return "";
    const ranking = getLandRanking(world, world.nations.length);
    const index = ranking.findIndex((row) => row.nationId === shot.nationIds[0]);
    return index < 0 ? "" : tr("cinemaStats", Math.round(ranking[index]!.share * 100), index + 1);
  };
  const show = (shot: CinemaShot, nowMs: number, dwellMs: number, entry?: ChronicleEntry): void => {
    move(shot.box, { durationMs: GLIDE_MS, maxScale: SHOT_MAX_SCALE });
    const stats = describeStats(shot);
    caption.replaceChildren(Object.assign(document.createElement("span"), { textContent: describe(shot, entry) }), ...(stats ? [Object.assign(document.createElement("small"), { className: "cinema-caption-stats", textContent: stats })] : []));
    caption.dataset.kind = shot.kind;
    caption.classList.add("cinema-caption-visible");
    shotStartedAt = nowMs;
    nextShotAt = nowMs + dwellMs;
    heldBox = shot.box;
    pullOut = !pullOut;
    caption.style.setProperty("--cinema-dwell", `${dwellMs}ms`);
    caption.classList.remove("cinema-caption-timing");
    void caption.offsetWidth;
    caption.classList.add("cinema-caption-timing");
    driftAt = nowMs + GLIDE_MS;
    rememberShot(history, shot);
  };
  const headlineShot = (entry: ChronicleEntry): CinemaShot | null => {
    const boxes = entry.nationIds.map((id) => getNationBounds(world, id)).filter((box): box is NationBounds => box !== null);
    if (!boxes.length) return null;
    const box = boxes.reduce((sum, next) => ({ minX: Math.min(sum.minX, next.minX), minY: Math.min(sum.minY, next.minY), maxX: Math.max(sum.maxX, next.maxX), maxY: Math.max(sum.maxY, next.maxY) }));
    return { kind: "headline", box, nationIds: entry.nationIds };
  };

  return {
    caption,
    card,
    isActive: () => active,
    update: (nowMs) => {
      // With nobody touching the screen for a while, the show starts by itself.
      if (!active && document.body.classList.contains("idle-cinema-on") && nowMs - lastInputAt > IDLE_START_MS) {
        active = true;
        startedByIdle = true;
        apply();
        // The idle show also tucks the panels away, and the next input brings them back.
        if (document.body.classList.contains(IDLE_IMMERSIVE_CLASS) && !document.body.classList.contains("immersive")) { enteredImmersive = true; toggleImmersive(); }
      }
      if (!active) return;
      // Remember the newest major headline; it is shown once the current shot has had its minimum time.
      if (chronicle.version !== seenVersion) {
        const added = chronicle.entries.slice(-(chronicle.version - seenVersion));
        const fresh = added.filter((entry) => CINEMA_HEADLINE_KINDS.has(entry.kind) && entry.nationId);
        seenVersion = chronicle.version;
        pendingHeadline = fresh.at(-1) ?? pendingHeadline;
        const grand = added.filter((entry) => TITLE_CARD_KINDS.has(entry.kind) || (entry.kind === "year-summary" && Number(entry.names[0]) % RECAP_EVERY_YEARS === 0)).at(-1);
        if (grand) showCard(grand);
      }
      // The camera stays put while the timeline is open.
      if (document.body.classList.contains("timeline-open")) { nextShotAt = Math.max(nextShotAt, nowMs + 2000); return; }
      if (nowMs < pausedUntil) { caption.classList.remove("cinema-caption-visible"); nextShotAt = 0; return; }
      // After arriving, push in slowly so the shot never feels frozen.
      if (heldBox && nowMs >= driftAt) {
        move(heldBox, { durationMs: Math.max(1000, nextShotAt - nowMs), maxScale: SHOT_MAX_SCALE, zoomFactor: pullOut ? PULL_OUT : PUSH_IN, linear: true });
        driftAt = Infinity;
      }
      if (pendingHeadline && nowMs - shotStartedAt >= MIN_DWELL_MS) {
        const entry = pendingHeadline;
        pendingHeadline = null;
        const shot = headlineShot(entry);
        if (shot) { show(shot, nowMs, HEADLINE_DWELL_MS, entry); return; }
      }
      if (nowMs < nextShotAt) return;
      const shot = chooseTourShot(world, history);
      if (shot) show(shot, nowMs, SHOT_DWELL_MS);
      else nextShotAt = nowMs + 3000;
    },
  };
}
