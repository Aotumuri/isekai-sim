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
 * @returns The scale and the container position.
 */
export function computeFocusTransform(bounds: NationBounds, view: { width: number; height: number }, minScale: number): { scale: number; x: number; y: number } {
  const usableWidth = Math.max(1, view.width - LEFT_DOCK_WIDTH);
  const spanX = Math.max(1, bounds.maxX - bounds.minX) * FOCUS_PADDING;
  const spanY = Math.max(1, bounds.maxY - bounds.minY) * FOCUS_PADDING;
  const scale = Math.min(MAX_FOCUS_SCALE, Math.max(minScale, Math.min(usableWidth / spanX, view.height / spanY)));
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  return { scale, x: LEFT_DOCK_WIDTH + usableWidth / 2 - centerX * scale, y: TOP_BAR_HEIGHT + view.height / 2 - centerY * scale };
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
  let frame = 0;
  return (nationId) => {
    const bounds = getNationBounds(world, nationId);
    if (!bounds) return;
    const view = { width: renderer.app.screen.width - renderer.uiRightWidth, height: renderer.app.screen.height - TOP_BAR_HEIGHT };
    const target = computeFocusTransform(bounds, view, minScale);
    const container = renderer.worldContainer;
    const from = { scale: container.scale.x, x: container.position.x, y: container.position.y };
    const started = performance.now();
    cancelAnimationFrame(frame);
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / TWEEN_MS);
      const eased = t * t * (3 - 2 * t);
      container.scale.set(from.scale + (target.scale - from.scale) * eased);
      container.position.set(from.x + (target.x - from.x) * eased, from.y + (target.y - from.y) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
}
