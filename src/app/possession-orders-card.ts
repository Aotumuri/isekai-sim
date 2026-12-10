// Lets the possessed nation draw military orders on the map: an advance arrow to pull a front forward, or a painted landing area.
import { Graphics } from "pixi.js";
import { getMapView } from "../render/map-view-state";
import { buildRegionBounds, findRegion } from "../render/region/hit-test";
import type { Renderer } from "../render/renderer";
import { advanceFrontTo, launchLandingAt } from "../sim/player-fronts";
import { getPlayerNation } from "../sim/player-nation";
import { buildWarAdjacency, isAtWar } from "../sim/war-state";
import { getMesoById, getOwnerByMesoId } from "../sim/world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";
import { tr } from "./i18n";

type OrderMode = "none" | "advance" | "landing";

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
  card.innerHTML = `<h3 data-title></h3><div class="possession-actions"><button type="button" data-tool="advance"></button><button type="button" data-tool="landing"></button><button type="button" data-tool="none"></button></div>
    <p class="possession-hint" data-hint></p><p role="status" data-status></p>`;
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
  const center = (id: MesoRegionId) => getMesoById(world).get(id)?.center;
  const setPreview = (ids: Iterable<MesoRegionId>) => { const view = getMapView(world); view.territoryPreviewIds = [...ids]; view.revision++; };
  const clearGesture = () => { start = null; painted = new Set(); preview.clear(); setPreview([]); };
  const setMode = (next: OrderMode) => { mode = next; clearGesture(); status = ""; canvas.style.cursor = next === "none" ? "" : "crosshair"; shown = ""; };

  const drawArrow = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    preview.clear();
    preview.lineStyle(7, 0xffd35c, 0.95).moveTo(from.x, from.y).lineTo(to.x, to.y);
    const angle = Math.atan2(to.y - from.y, to.x - from.x), size = 22;
    preview.lineStyle(0).beginFill(0xffd35c, 0.95).drawPolygon([to.x, to.y, to.x - size * Math.cos(angle - 0.45), to.y - size * Math.sin(angle - 0.45), to.x - size * Math.cos(angle + 0.45), to.y - size * Math.sin(angle + 0.45)]).endFill();
  };

  // Capture-phase listeners run before the camera's, so a stopped event never pans the map.
  const parent = canvas.parentElement ?? canvas;
  const onDown = (event: PointerEvent) => {
    if (mode === "none" || event.button !== 0 || !getPlayerNation(world)) return;
    event.stopPropagation();
    const hit = districtAt(event);
    start = hit.id;
    painted = new Set(hit.id ? [hit.id] : []);
    if (mode === "landing") setPreview(painted);
  };
  const onMove = (event: PointerEvent) => {
    if (mode === "none" || !start) return;
    event.stopPropagation();
    const hit = districtAt(event);
    if (mode === "advance") { const from = center(start); if (from) drawArrow(from, { x: hit.x, y: hit.y }); }
    else if (hit.id && !painted.has(hit.id)) { painted.add(hit.id); setPreview(painted); }
  };
  const onUp = (event: PointerEvent) => {
    if (mode === "none" || !start) return;
    event.stopPropagation();
    const player = getPlayerNation(world);
    const hit = districtAt(event);
    if (player && mode === "advance") {
      status = hit.id && advanceFrontTo(world, hit.id, 1) ? tr("pcAdvanceSet") : tr("pcOrderAdvanceInvalid");
    } else if (player && mode === "landing") {
      const owners = getOwnerByMesoId(world), wars = buildWarAdjacency(world.wars);
      const ports = [...painted].filter((id) => getMesoById(world).get(id)?.building === "port" && owners.get(id) && owners.get(id) !== player.nationId && isAtWar(player.nationId, owners.get(id)!, wars));
      const units = world.units.filter((unit) => unit.nationId === player.nationId && unit.domain === "land" && unit.manpower > 0).length;
      const each = Math.max(1, Math.floor(units / Math.max(1, ports.length) / 2));
      const launched = ports.filter((id) => launchLandingAt(world, id, each)).length;
      status = !ports.length ? tr("pcOrderLandingNoPort") : launched ? tr("pcOrderLandingDone", launched) : tr("pcLandingFailed");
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
    const key = `${mode}:${status}:${tr("pcOrdersTitle")}`;
    if (key === shown) return;
    shown = key;
    q("[data-title]").textContent = tr("pcOrdersTitle");
    q("[data-tool=advance]").textContent = tr("pcToolAdvance");
    q("[data-tool=landing]").textContent = tr("pcToolLanding");
    q("[data-tool=none]").textContent = tr("pcToolCancel");
    for (const button of card.querySelectorAll<HTMLElement>("[data-tool]")) button.setAttribute("aria-pressed", String(button.dataset.tool === mode));
    q("[data-hint]").textContent = tr(mode === "advance" ? "pcOrdersHintAdvance" : mode === "landing" ? "pcOrdersHintLanding" : "pcOrdersHintIdle");
    q("[data-status]").textContent = status;
  };
}
