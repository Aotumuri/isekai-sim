// Lets the possessed nation draw military orders on the map: an advance arrow to pull a front forward, or a painted landing area.
import { Graphics } from "pixi.js";
import { getMapView } from "../render/map-view-state";
import { buildRegionBounds, findRegion } from "../render/region/hit-test";
import type { Renderer } from "../render/renderer";
import { launchLandingAt } from "../sim/player-fronts";
import { addPlayerLine, LINE_SHARES, removePlayerLine, setPlayerLineShare } from "../sim/player-lines";
import { getPlayerNation } from "../sim/player-nation";
import { cancelPlayerLanding } from "../sim/amphibious";
import { getPlayerLandingIssue, listPlayerLandings } from "../sim/player-landings";
import { getMesoById } from "../sim/world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";
import { describeLanding, describeLandingIssue } from "./possession-landing-text";

/** Most landing plans the card lists. */
const MAX_LANDING_ROWS = 5;

type OrderMode = "none" | "line" | "landing";

/**
 * Attaches the orders card and its map gestures. While a tool is active the camera does not pan.
 *
 * @param host Element the card is appended to.
 * @param world World the orders are issued in.
 * @param renderer Renderer that supplies the canvas, camera and overlay layers.
 * @returns A function that refreshes the card.
 */
export function attachPossessionOrdersCard(host: HTMLElement, world: WorldState, renderer: Renderer): () => void {
  const card = document.createElement("section");
  card.className = "possession-card possession-orders";
  card.innerHTML = `<h3 data-title></h3><div class="possession-actions"><button type="button" data-tool="line"></button><button type="button" data-tool="landing"></button><button type="button" data-tool="none"></button></div>
    <p class="possession-hint" data-hint></p><div data-lines></div><h4 data-landings-title></h4><div data-landings></div><p role="status" data-status></p>`;
  host.append(card);
  const q = (selector: string) => card.querySelector<HTMLElement>(selector)!;
  const canvas = renderer.app.view as HTMLCanvasElement;
  const bounds = buildRegionBounds(world.microRegions);
  const preview = new Graphics();
  renderer.worldLayers.layers.NationLabels.addChild(preview);
  let mode: OrderMode = "none";
  let status = "";
  let shown = "";
  let start: MesoRegionId | null = null;
  let painted = new Set<MesoRegionId>();

  const districtAt = (event: PointerEvent): { id: MesoRegionId | null; x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    const point = renderer.worldContainer.toLocal({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    return { id: findRegion(point, world.microRegions, bounds)?.mesoRegionId ?? null, x: point.x, y: point.y };
  };
  const setPreview = (ids: Iterable<MesoRegionId>) => { const view = getMapView(world); view.territoryPreviewIds = [...ids]; view.revision++; };
  const clearGesture = () => { start = null; painted = new Set(); preview.clear(); setPreview([]); };
  const setMode = (next: OrderMode) => { mode = next; clearGesture(); status = ""; canvas.style.cursor = next === "none" ? "" : "crosshair"; shown = ""; };

  // Capture-phase listeners run before the camera's, so a stopped event never pans the map.
  const parent = canvas.parentElement ?? canvas;
  const onDown = (event: PointerEvent) => {
    if (mode === "none" || event.button !== 0 || !getPlayerNation(world)) return;
    event.stopPropagation();
    const hit = districtAt(event);
    start = hit.id;
    painted = new Set(hit.id ? [hit.id] : []);
    setPreview(painted);
  };
  const onMove = (event: PointerEvent) => {
    if (mode === "none" || !start) return;
    event.stopPropagation();
    const hit = districtAt(event);
    if (hit.id && !painted.has(hit.id)) { painted.add(hit.id); setPreview(painted); }
  };
  const onUp = (event: PointerEvent) => {
    if (mode === "none" || !start) return;
    event.stopPropagation();
    const player = getPlayerNation(world);
    const hit = districtAt(event);
    if (hit.id) painted.add(hit.id);
    if (player && mode === "line") {
      const line = addPlayerLine(world, [...painted], 0.5);
      status = line ? tr("pcOrderLineDrawn", line.id, line.districts.length) : tr("pcOrderLineInvalid");
    } else if (player && mode === "landing") {
      // Ports first; a painted coast without one gets a beach landing.
      const sites = [...painted].filter((id) => getPlayerLandingIssue(world, id, 1) === null);
      const ports = sites.filter((id) => getMesoById(world).get(id)?.building === "port");
      const targets = ports.length ? ports : sites.slice(0, 1);
      const units = world.units.filter((unit) => unit.nationId === player.nationId && unit.domain === "land" && unit.manpower > 0).length;
      const each = Math.max(1, Math.floor(units / Math.max(1, targets.length) / 2));
      const launched = targets.filter((id) => launchLandingAt(world, id, each)).length;
      const firstIssue = [...painted].map((id) => getPlayerLandingIssue(world, id, each)).find((issue) => issue && issue !== "not-enemy" && issue !== "not-coast") ?? null;
      status = launched ? tr("pcOrderLandingDone", launched) : !targets.length && !firstIssue ? tr("pcOrderLandingNoPort") : describeLandingIssue(firstIssue);
    }
    clearGesture();
    shown = "";
  };
  parent.addEventListener("pointerdown", onDown, true);
  parent.addEventListener("pointermove", onMove, true);
  parent.addEventListener("pointerup", onUp, true);
  window.addEventListener("keydown", (event) => { if (event.code === "Escape" && mode !== "none") setMode("none"); });
  for (const button of card.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
    button.onclick = () => setMode(button.dataset.tool === mode ? "none" : button.dataset.tool as OrderMode);
  }

  return () => {
    const player = getPlayerNation(world);
    card.hidden = !player;
    if (!player) { if (mode !== "none") setMode("none"); return; }
    const lines = player.lines ?? [];
    const landings = listPlayerLandings(world).slice(0, MAX_LANDING_ROWS);
    const landingTexts = landings.map(describeLanding);
    const key = `${mode}:${status}:${lines.map((line) => `${line.id}:${line.share}:${line.districts.length}`).join(",")}:${landingTexts.join("|")}:${tr("pcOrdersTitle")}`;
    if (key === shown) return;
    shown = key;
    q("[data-title]").textContent = tr("pcOrdersTitle");
    q("[data-tool=line]").textContent = tr("pcToolLine");
    q("[data-tool=landing]").textContent = tr("pcToolLanding");
    q("[data-tool=none]").textContent = tr("pcToolCancel");
    for (const button of card.querySelectorAll<HTMLElement>("[data-tool]")) button.setAttribute("aria-pressed", String(button.dataset.tool === mode));
    q("[data-hint]").textContent = tr(mode === "line" ? "pcOrdersHintLine" : mode === "landing" ? "pcOrdersHintLanding" : "pcOrdersHintIdle");
    q("[data-status]").textContent = status;
    q("[data-landings-title]").textContent = landings.length ? tr("pcLandingsTitle") : "";
    q("[data-landings]").replaceChildren(...landings.map((landing, index) => {
      const row = document.createElement("div");
      row.className = "possession-line-row";
      const text = Object.assign(document.createElement("span"), { textContent: landingTexts[index] });
      row.append(text);
      if (["waiting-transport", "waiting-escort", "waiting-troops", "gathering", "ready"].includes(landing.stage)) {
        const cancel = Object.assign(document.createElement("button"), { type: "button", textContent: "✕", title: tr("pcLandingCancel") });
        cancel.onclick = () => { cancelPlayerLanding(world, landing.id); shown = ""; };
        row.append(cancel);
      }
      return row;
    }));
    q("[data-lines]").replaceChildren(...lines.map((line) => {
      const row = document.createElement("div");
      row.className = "possession-line-row";
      const name = document.createElement("b");
      name.textContent = tr("pcLineRow", line.id, line.districts.length);
      const share = document.createElement("select");
      share.title = tr("pcLineShare");
      for (const value of LINE_SHARES) share.append(Object.assign(document.createElement("option"), { value: String(value), textContent: `${Math.round(value * 100)}%`, selected: Math.abs(line.share - value) < 0.01 }));
      share.onchange = () => { setPlayerLineShare(world, line.id, Number(share.value)); shown = ""; };
      const remove = document.createElement("button");
      remove.type = "button"; remove.textContent = "✕"; remove.title = tr("pcLineRemove");
      remove.onclick = () => { removePlayerLine(world, line.id); shown = ""; };
      row.append(name, share, remove);
      return row;
    }));
  };
}
