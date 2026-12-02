// Smoothly moves the map camera so a nation fills the view, used by auto-follow during idle watching.
import type { NationId } from "../../worldgen/nation";
import type { WorldState } from "../../sim/world-state";
import type { Renderer } from "../renderer";

const TOP_BAR_HEIGHT = 44;
const LEFT_DOCK_WIDTH = 250;
const MAX_FOCUS_SCALE = 2.5;
const FOCUS_PADDING = 1.8;
const TWEEN_MS = 900;

/** Bounding box of a nation's districts in world coordinates. */
export interface NationBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Computes the bounding box of every district a nation owns.
 *
 * @param world World to read.
 * @param nationId Nation to measure.
 * @returns The box, or null when the nation owns no district.
 */
export function getNationBounds(world: WorldState, nationId: NationId): NationBounds | null {
  const owned = new Set(world.macroRegions.filter((macro) => macro.nationId === nationId).flatMap((macro) => macro.mesoRegionIds));
  let bounds: NationBounds | null = null;
  for (const region of world.mesoRegions) {
    if (!owned.has(region.id)) continue;
    const { x, y } = region.center;
    bounds = bounds
      ? { minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y), maxX: Math.max(bounds.maxX, x), maxY: Math.max(bounds.maxY, y) }
      : { minX: x, minY: y, maxX: x, maxY: y };
  }
  return bounds;
}

/**
 * Chooses the scale and position that centers a box in the visible map area.
 *
 * @param bounds Box to show, in world coordinates.
 * @param view Visible map size in pixels, excluding the top bar and right docks; the left dock is excluded here.
 * @param minScale Smallest allowed scale.
 * @param maxScale Largest allowed scale.
 * @returns The scale and the container position.
 */
export function computeFocusTransform(bounds: NationBounds, view: { width: number; height: number }, minScale: number, maxScale = MAX_FOCUS_SCALE): { scale: number; x: number; y: number } {
  const usableWidth = Math.max(1, view.width - LEFT_DOCK_WIDTH);
  const spanX = Math.max(1, bounds.maxX - bounds.minX) * FOCUS_PADDING;
  const spanY = Math.max(1, bounds.maxY - bounds.minY) * FOCUS_PADDING;
  const scale = Math.min(maxScale, Math.max(minScale, Math.min(usableWidth / spanX, view.height / spanY)));
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  return { scale, x: LEFT_DOCK_WIDTH + usableWidth / 2 - centerX * scale, y: TOP_BAR_HEIGHT + view.height / 2 - centerY * scale };
}

/** Options of a camera move. */
export interface CameraMoveOptions {
  /** Duration of the move in milliseconds. */
  durationMs?: number;
  /** Largest scale the move may end at. */
  maxScale?: number;
  /** Multiplies the final scale, for a slow push-in after arriving. */
  zoomFactor?: number;
  /** Uses constant speed instead of easing in and out. */
  linear?: boolean;
}

/**
 * Creates a function that glides the camera so a box fills the view.
 *
 * @param renderer Renderer whose world container is moved.
 * @param minScale Smallest scale the camera may use.
 * @returns A function that starts a camera move; a new move replaces the running one.
 */
export function createCameraMover(renderer: Renderer, minScale: number): (bounds: NationBounds, options?: CameraMoveOptions) => void {
  let frame = 0;
  return (bounds, options = {}) => {
    const view = { width: renderer.app.screen.width, height: renderer.app.screen.height - TOP_BAR_HEIGHT };
    const base = computeFocusTransform(bounds, view, minScale, options.maxScale);
    const zoom = options.zoomFactor ?? 1;
    // Zooming about the box centre keeps it centred in the visible area.
    const anchorX = (bounds.minX + bounds.maxX) / 2;
    const anchorY = (bounds.minY + bounds.maxY) / 2;
    const scale = base.scale * zoom;
    const target = { scale, x: base.x + anchorX * (base.scale - scale), y: base.y + anchorY * (base.scale - scale) };
    const container = renderer.worldContainer;
    const from = { scale: container.scale.x, x: container.position.x, y: container.position.y };
    const duration = options.durationMs ?? TWEEN_MS;
    const started = performance.now();
    cancelAnimationFrame(frame);
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = options.linear ? t : t * t * (3 - 2 * t);
      container.scale.set(from.scale + (target.scale - from.scale) * eased);
      container.position.set(from.x + (target.x - from.x) * eased, from.y + (target.y - from.y) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
}

/**
 * Creates a function that glides the camera to a nation.
 *
 * @param renderer Renderer whose world container is moved.
 * @param world World to read.
 * @param minScale Smallest scale the camera may use.
 * @returns A function that starts a camera move to the given nation.
 */
export function createCameraFocus(renderer: Renderer, world: WorldState, minScale: number): (nationId: NationId) => void {
  const move = createCameraMover(renderer, minScale);
  return (nationId) => {
    const bounds = getNationBounds(world, nationId);
    if (bounds) move(bounds);
  };
}
