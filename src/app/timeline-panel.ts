// Timeline and timelapse: replays recorded world maps so the rise and fall of powers can be watched like a film.
import type { Chronicle } from "../sim/chronicle";
import { createTerritoryHistory, findNearestSnapshot, recordTerritoryHistory, tallySnapshot, type TerritoryHistory } from "../sim/territory-history";
import { createTerritoryMapRenderer, type TerritoryMapRenderer } from "../render/territory-map-renderer";
import { getNationColor } from "../render/nation-color";
import { getNationName } from "../sim/nation-identity";
import { SNAPSHOT_KINDS, TURNING_POINT_KINDS } from "./spectator-kinds";
import { translateEventMessage } from "./event-translation";
import { formatLocalizedDate, getUiLanguage, translateHeadline, tr } from "./i18n";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";

/** Width of the map canvas in pixels. */
const MAP_WIDTH = 760;
/** Snapshots shown per second at replay speed 1. */
const SNAPSHOTS_PER_SECOND = 6;
/** Replay speed multipliers offered to the viewer. */
const REPLAY_SPEEDS = [1, 2, 4] as const;
/** Powers listed beside the map. */
const LEGEND_ROWS = 8;
/** Nations drawn in the share chart; the rest are grouped. */
const CHART_SERIES = 7;
/** Chart height in pixels. */
const CHART_HEIGHT = 70;
/** Ongoing wars from which a snapshot counts as a stretch of heavy fighting. */
const WAR_BAND_WARS = 3;
/** Snapshots back from the shown one whose turning points still appear as subtitles. */
const SUBTITLE_WINDOW = 3;
/** Era pictures shown under the controls. */
const ERA_THUMBNAILS = 6;
/** Width of an era picture in pixels. */
const THUMBNAIL_WIDTH = 150;
/** Most turning points listed. */
const MILESTONE_LIMIT = 80;

/** Handle returned by attachTimelinePanel. */
export interface TimelinePanel {
  /** Records snapshots and keeps the open view current; call once per frame. */
  update: () => void;
}

/**
 * Attaches the timeline overlay with its toggle (button and T key).
 *
 * @param host Top bar element that receives the toggle button.
 * @param root Element that receives the overlay.
 * @param world World to record.
 * @param chronicle Headlines used as turning points.
 * @returns The per-frame updater.
 */
export function attachTimelinePanel(host: HTMLElement, root: HTMLElement, world: WorldState, chronicle: Chronicle): TimelinePanel {
  const language = getUiLanguage();
  const history: TerritoryHistory = createTerritoryHistory();
  let renderer: TerritoryMapRenderer | null = null;
  const button = Object.assign(document.createElement("button"), { type: "button", className: "timeline-toggle", title: tr("timelineTitle"), innerHTML: `${tr("timelineButton")} <kbd>T</kbd>` });
  host.querySelector(".top-bar-spacer")?.after(button);

  const overlay = Object.assign(document.createElement("div"), { className: "timeline-overlay", hidden: true });
  const dialog = Object.assign(document.createElement("section"), { className: "timeline-dialog", role: "dialog" });
  dialog.setAttribute("aria-label", tr("timelineHeading"));
  const heading = Object.assign(document.createElement("h2"), { textContent: tr("timelineHeading") });
  const frameLabel = Object.assign(document.createElement("span"), { className: "timeline-frame" });
  const closeButton = Object.assign(document.createElement("button"), { type: "button", className: "timeline-close", textContent: "×", title: tr("timelineClose") });
  const header = Object.assign(document.createElement("header"), { className: "timeline-header" });
  header.append(heading, frameLabel, closeButton);
  const canvas = Object.assign(document.createElement("canvas"), { className: "timeline-canvas" });
  const empty = Object.assign(document.createElement("p"), { className: "panel-hint", textContent: tr("timelineEmpty") });
  const chart = Object.assign(document.createElement("canvas"), { className: "timeline-chart", height: CHART_HEIGHT * 2, width: MAP_WIDTH * 2 });
  const subtitle = Object.assign(document.createElement("p"), { className: "timeline-subtitle", hidden: true });
  const eras = Object.assign(document.createElement("div"), { className: "timeline-eras" });
  const playButton = Object.assign(document.createElement("button"), { type: "button", className: "timeline-play" });
  const slider = Object.assign(document.createElement("input"), { type: "range", min: "0", max: "0", value: "0", className: "timeline-slider" });
  slider.setAttribute("aria-label", tr("timelineHeading"));
  const speedGroup = Object.assign(document.createElement("span"), { className: "timeline-speeds", title: tr("timelineSpeed") });
  const speedButtons = REPLAY_SPEEDS.map((value) => Object.assign(document.createElement("button"), { type: "button", textContent: `×${value}` }));
  speedGroup.append(...speedButtons);
  const liveButton = Object.assign(document.createElement("button"), { type: "button", textContent: tr("timelineLive") });
  const compareButton = Object.assign(document.createElement("button"), { type: "button", textContent: tr("timelineCompare"), title: tr("timelineCompareHint") });
  const saveButton = Object.assign(document.createElement("button"), { type: "button", textContent: tr("timelineSave") });
  const controls = Object.assign(document.createElement("div"), { className: "timeline-controls" });
  controls.append(playButton, slider, speedGroup, liveButton, compareButton, saveButton);
  const legend = Object.assign(document.createElement("ol"), { className: "timeline-legend" });
  const legendTitle = Object.assign(document.createElement("h3"), { textContent: tr("timelinePowers") });
  const milestonesTitle = Object.assign(document.createElement("h3"), { textContent: tr("timelineMilestones") });
  const milestones = Object.assign(document.createElement("ol"), { className: "timeline-milestones" });
  const side = Object.assign(document.createElement("div"), { className: "timeline-side" });
  side.append(legendTitle, legend, milestonesTitle, milestones);
  const body = Object.assign(document.createElement("div"), { className: "timeline-body" });
  const stage = Object.assign(document.createElement("div"), { className: "timeline-stage" });
  const frame = Object.assign(document.createElement("div"), { className: "timeline-canvas-frame" });
  frame.append(canvas, subtitle);
  stage.append(frame, empty, chart, controls, eras);
  body.append(stage, side);
  dialog.append(header, body);
  overlay.append(dialog);
  root.append(overlay);

  let selected = 0;
  let isPlaying = false;
  let speed: (typeof REPLAY_SPEEDS)[number] = 1;
  let followsLatest = true;
  let lastFrameAt = 0;
  let carry = 0;
  let drawnKey = "";
  let renderedMilestoneVersion = -1;
  let seenVersion = chronicle.version;
  let highlighted: NationId | null = null;
  let comparing = false;
  let splitRatio = 0.5;
  const compareBuffers: HTMLCanvasElement[] = [];
  /** Returns an offscreen canvas of the map size, created on first use. */
  const compareBuffer = (slot: number): HTMLCanvasElement => {
    const buffer = (compareBuffers[slot] ??= document.createElement("canvas"));
    buffer.width = renderer!.width;
    buffer.height = renderer!.height;
    return buffer;
  };
  const thumbnails = new Map<number, HTMLCanvasElement>();
  let renderedEraKey = "";
  let chartVersion = -1;
  let chartSeries: { color: string; shares: number[] }[] = [];

  const refreshButtons = (): void => {
    playButton.textContent = isPlaying ? `⏸ ${tr("timelinePause")}` : `▶ ${tr("timelinePlay")}`;
    speedButtons.forEach((item, index) => item.classList.toggle("timeline-speed-active", REPLAY_SPEEDS[index] === speed));
    liveButton.classList.toggle("timeline-speed-active", followsLatest);
    compareButton.classList.toggle("timeline-speed-active", comparing);
  };
  const renderMilestones = (): void => {
    renderedMilestoneVersion = chronicle.version;
    const entries = chronicle.entries.filter((entry) => TURNING_POINT_KINDS.has(entry.kind)).slice(-MILESTONE_LIMIT).reverse();
    if (!entries.length) { milestones.replaceChildren(Object.assign(document.createElement("li"), { className: "panel-hint", textContent: tr("timelineNoMilestones") })); return; }
    milestones.replaceChildren(...entries.map((entry) => {
      const item = Object.assign(document.createElement("li"), { className: `chronicle-${entry.kind}` });
      item.dataset.tick = String(entry.fastTick);
      item.textContent = `${formatLocalizedDate(language, entry.fastTick)} — ${translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text))}`;
      item.addEventListener("click", () => { followsLatest = false; isPlaying = false; show(findNearestSnapshot(history, entry.fastTick)); });
      return item;
    }));
  };
  const renderLegend = (rows: ReturnType<typeof tallySnapshot>): void => {
    const total = rows.reduce((sum, row) => sum + row.districts, 0) || 1;
    legend.replaceChildren(...rows.slice(0, LEGEND_ROWS).map((row) => {
      const item = document.createElement("li");
      item.classList.toggle("timeline-legend-active", highlighted === row.nationId);
      item.addEventListener("click", () => { highlighted = highlighted === row.nationId ? null : row.nationId; drawnKey = ""; show(selected); });
      const swatch = Object.assign(document.createElement("i"), { className: "timeline-swatch" });
      swatch.style.background = `#${getNationColor(row.nationId, world).toString(16).padStart(6, "0")}`;
      item.append(swatch, `${getNationName(world, row.nationId, "short")} · ${Math.round((row.districts / total) * 100)}%`);
      return item;
    }));
  };
  /** Rebuilds the share series when snapshots changed, then draws the chart with a cursor at the selected snapshot. */
  const drawChart = (): void => {
    const context = chart.getContext("2d");
    const count = history.snapshots.length;
    if (!context || count < 2) { chart.hidden = true; return; }
    chart.hidden = false;
    if (chartVersion !== history.version) {
      chartVersion = history.version;
      const tallies = history.snapshots.map((snapshot) => tallySnapshot(history, snapshot));
      const peak = new Map<string, number>();
      tallies.forEach((rows) => { const total = rows.reduce((sum, row) => sum + row.districts, 0) || 1; rows.forEach((row) => peak.set(row.nationId, Math.max(peak.get(row.nationId) ?? 0, row.districts / total))); });
      const top = [...peak].sort((a, b) => b[1] - a[1]).slice(0, CHART_SERIES).map(([id]) => id);
      chartSeries = top.map((id) => ({ color: `#${getNationColor(id as never, world).toString(16).padStart(6, "0")}`, shares: tallies.map((rows) => { const total = rows.reduce((sum, row) => sum + row.districts, 0) || 1; return (rows.find((row) => row.nationId === id)?.districts ?? 0) / total; }) }));
    }
    const { width, height } = chart;
    context.clearRect(0, 0, width, height);
    // Nations outside the drawn series show as the neutral backdrop.
    context.fillStyle = "#3a4a5f";
    context.fillRect(0, 0, width, height);
    const base = new Array<number>(count).fill(0);
    for (const series of chartSeries) {
      context.beginPath();
      series.shares.forEach((share, index) => { const x = (index / (count - 1)) * width; const y = height - (base[index]! + share) * height; if (index === 0) context.moveTo(x, y); else context.lineTo(x, y); });
      for (let index = count - 1; index >= 0; index -= 1) context.lineTo((index / (count - 1)) * width, height - base[index]! * height);
      context.closePath();
      context.fillStyle = series.color;
      context.fill();
      series.shares.forEach((share, index) => { base[index]! += share; });
    }
    // A red strip along the bottom marks the stretches with many wars at once.
    history.snapshots.forEach((snapshot, index) => {
      if (snapshot.warCount < WAR_BAND_WARS) return;
      context.fillStyle = `rgba(255, 60, 40, ${Math.min(1, 0.6 + snapshot.warCount * 0.07)})`;
      context.fillRect(((index - 0.5) / (count - 1)) * width, height - 12, width / (count - 1) + 1, 12);
    });
    // Ticks along the top edge mark the turning points.
    context.fillStyle = "rgba(255, 255, 255, 0.75)";
    for (const entry of chronicle.entries) {
      if (!TURNING_POINT_KINDS.has(entry.kind)) continue;
      const index = findNearestSnapshot(history, entry.fastTick);
      if (index >= 0) context.fillRect((index / (count - 1)) * width - 1, 0, 2, 14);
    }
    const cursorX = (selected / (count - 1)) * width;
    context.fillStyle = "#ffffff";
    context.fillRect(cursorX - 1, 0, 3, height);
  };
  /** Rebuilds the strip of era thumbnails; each picture is painted once and reused. */
  const renderEras = (): void => {
    const marks = chronicle.entries.filter((entry) => entry.kind === "era-began" || entry.kind === "tech-era").slice(-ERA_THUMBNAILS);
    const key = `${history.version}|${marks.map((entry) => entry.fastTick).join(",")}`;
    if (key === renderedEraKey || !history.snapshots.length) return;
    renderedEraKey = key;
    renderer ??= createTerritoryMapRenderer(world, MAP_WIDTH);
    const cards = marks.map((entry) => {
      const index = findNearestSnapshot(history, entry.fastTick);
      const snapshot = history.snapshots[index]!;
      let picture = thumbnails.get(snapshot.fastTick);
      if (!picture) {
        const full = Object.assign(document.createElement("canvas"), { width: renderer!.width, height: renderer!.height });
        const fullContext = full.getContext("2d");
        if (fullContext) renderer!.draw(fullContext, history, snapshot);
        picture = Object.assign(document.createElement("canvas"), { width: THUMBNAIL_WIDTH, height: Math.round((THUMBNAIL_WIDTH * renderer!.height) / renderer!.width) });
        picture.getContext("2d")?.drawImage(full, 0, 0, picture.width, picture.height);
        thumbnails.set(snapshot.fastTick, picture);
      }
      const card = Object.assign(document.createElement("button"), { type: "button", className: "timeline-era-card" });
      const copy = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height });
      copy.getContext("2d")?.drawImage(picture, 0, 0);
      card.append(copy, Object.assign(document.createElement("span"), { textContent: formatLocalizedDate(language, snapshot.fastTick) }));
      card.addEventListener("click", () => { followsLatest = false; isPlaying = false; refreshButtons(); show(index); });
      return card;
    });
    eras.replaceChildren(...(cards.length ? [Object.assign(document.createElement("h3"), { textContent: tr("timelineEras") }), ...cards] : []));
  };
  /** Paints the snapshot at an index and updates the labels. */
  function show(index: number): void {
    if (!history.snapshots.length) return;
    selected = Math.max(0, Math.min(history.snapshots.length - 1, index));
    const snapshot = history.snapshots[selected]!;
    const key = `${history.version}|${selected}|${highlighted}|${comparing}|${comparing ? Math.round(splitRatio * 100) : 0}`;
    slider.max = String(history.snapshots.length - 1);
    slider.value = String(selected);
    if (key === drawnKey) return;
    drawnKey = key;
    drawChart();
    renderer ??= createTerritoryMapRenderer(world, MAP_WIDTH);
    canvas.width = renderer.width;
    canvas.height = renderer.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    const latest = history.snapshots[history.snapshots.length - 1]!;
    const isSplit = comparing && latest !== snapshot;
    if (isSplit) {
      // Split view: the chosen moment on the left of the divider, the latest world on the right.
      const left = compareBuffer(0);
      const right = compareBuffer(1);
      renderer.draw(left.getContext("2d")!, history, snapshot, highlighted);
      renderer.draw(right.getContext("2d")!, history, latest, highlighted);
      const splitX = Math.round(splitRatio * renderer.width);
      context.drawImage(right, 0, 0);
      context.drawImage(left, 0, 0, splitX, renderer.height, 0, 0, splitX, renderer.height);
      context.fillStyle = "#ffffff";
      context.fillRect(splitX - 1, 0, 2, renderer.height);
    } else renderer.draw(context, history, snapshot, highlighted);
    const rows = tallySnapshot(history, snapshot);
    const date = formatLocalizedDate(language, snapshot.fastTick);
    // The date is stamped into the picture so a saved image is self-explanatory.
    context.font = '600 16px "Noto Sans", system-ui, sans-serif';
    context.textBaseline = "bottom";
    context.lineWidth = 4;
    context.strokeStyle = "rgba(8, 15, 26, 0.85)";
    context.fillStyle = "#f3f7ff";
    context.strokeText(date, 10, renderer.height - 8);
    context.fillText(date, 10, renderer.height - 8);
    if (isSplit) {
      const latestDate = formatLocalizedDate(language, latest.fastTick);
      context.textAlign = "right";
      context.strokeText(latestDate, renderer.width - 10, renderer.height - 8);
      context.fillText(latestDate, renderer.width - 10, renderer.height - 8);
      context.textAlign = "left";
    }
    frameLabel.textContent = tr("timelineFrame", date, rows.length);
    // Turning points since a few snapshots ago appear as a subtitle over the map.
    const windowStart = history.snapshots[Math.max(0, selected - SUBTITLE_WINDOW)]!.fastTick;
    const recent = chronicle.entries.filter((entry) => TURNING_POINT_KINDS.has(entry.kind) && entry.fastTick > windowStart && entry.fastTick <= snapshot.fastTick).slice(-2);
    subtitle.hidden = recent.length === 0;
    subtitle.textContent = recent.map((entry) => translateHeadline(language, entry.kind, entry.names, translateEventMessage(language, entry.text))).join("  ·  ");
    renderLegend(rows);
    milestones.querySelectorAll<HTMLElement>("li[data-tick]").forEach((item) => item.classList.toggle("timeline-milestone-past", Number(item.dataset.tick) <= snapshot.fastTick));
  }

  const open = (): void => {
    overlay.hidden = false;
    document.body.classList.add("timeline-open");
    followsLatest = true;
    refreshButtons();
    renderMilestones();
    drawnKey = "";
    show(history.snapshots.length - 1);
  };
  const close = (): void => { overlay.hidden = true; document.body.classList.remove("timeline-open"); isPlaying = false; refreshButtons(); };
  const toggle = (): void => { if (overlay.hidden) open(); else close(); };
  button.addEventListener("click", toggle);
  closeButton.addEventListener("click", close);
  overlay.addEventListener("pointerdown", (event) => { if (event.target === overlay) close(); });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape" && !overlay.hidden) { close(); return; }
    if (!overlay.hidden && !(event.target instanceof HTMLElement && event.target.closest("input,select,textarea,button"))) {
      if (event.code === "Space") { event.preventDefault(); playButton.click(); return; }
      if (event.code === "ArrowLeft" || event.code === "ArrowRight") { followsLatest = false; isPlaying = false; refreshButtons(); show(selected + (event.code === "ArrowLeft" ? -1 : 1)); return; }
    }
    if (event.code !== "KeyT" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea"))) return;
    toggle();
  });
  const seekFromChart = (event: PointerEvent): void => {
    const rect = chart.getBoundingClientRect();
    followsLatest = false;
    isPlaying = false;
    refreshButtons();
    show(Math.round(((event.clientX - rect.left) / rect.width) * (history.snapshots.length - 1)));
  };
  chart.addEventListener("pointerdown", (event) => { chart.setPointerCapture(event.pointerId); seekFromChart(event); });
  chart.addEventListener("pointermove", (event) => { if (chart.hasPointerCapture(event.pointerId)) seekFromChart(event); });
  playButton.addEventListener("click", () => {
    isPlaying = !isPlaying;
    followsLatest = false;
    // Playing from the end restarts the film.
    if (isPlaying && selected >= history.snapshots.length - 1) show(0);
    lastFrameAt = performance.now();
    carry = 0;
    refreshButtons();
  });
  slider.addEventListener("input", () => { followsLatest = false; isPlaying = false; refreshButtons(); show(Number(slider.value)); });
  speedButtons.forEach((item, index) => item.addEventListener("click", () => { speed = REPLAY_SPEEDS[index]!; refreshButtons(); }));
  liveButton.addEventListener("click", () => { followsLatest = true; isPlaying = false; refreshButtons(); show(history.snapshots.length - 1); });
  saveButton.addEventListener("click", () => {
    const link = Object.assign(document.createElement("a"), { download: `isekai-sim-${String(history.snapshots[selected]?.fastTick ?? 0).padStart(6, "0")}.png`, href: canvas.toDataURL("image/png") });
    link.click();
  });
  compareButton.addEventListener("click", () => { comparing = !comparing; refreshButtons(); drawnKey = ""; show(selected); });
  // In split view the divider follows the pointer across the map.
  canvas.addEventListener("pointermove", (event) => {
    if (!comparing) return;
    const rect = canvas.getBoundingClientRect();
    splitRatio = Math.max(0.02, Math.min(0.98, (event.clientX - rect.left) / rect.width));
    show(selected);
  });
  refreshButtons();

  return {
    update: () => {
      recordTerritoryHistory(world, history);
      if (chronicle.version !== seenVersion) {
        const fresh = chronicle.entries.slice(-(chronicle.version - seenVersion));
        seenVersion = chronicle.version;
        if (fresh.some((entry) => SNAPSHOT_KINDS.has(entry.kind))) recordTerritoryHistory(world, history, true);
      }
      if (overlay.hidden) return;
      if (chronicle.version !== renderedMilestoneVersion) { renderMilestones(); drawnKey = ""; }
      renderEras();
      empty.hidden = history.snapshots.length > 0;
      canvas.hidden = !empty.hidden;
      if (isPlaying) {
        const now = performance.now();
        carry += ((now - lastFrameAt) / 1000) * SNAPSHOTS_PER_SECOND * speed;
        lastFrameAt = now;
        const steps = Math.floor(carry);
        carry -= steps;
        if (steps > 0) {
          if (selected + steps >= history.snapshots.length - 1) { show(history.snapshots.length - 1); isPlaying = false; followsLatest = true; refreshButtons(); }
          else show(selected + steps);
        }
      } else if (followsLatest) show(history.snapshots.length - 1);
      else show(selected);
    },
  };
}
