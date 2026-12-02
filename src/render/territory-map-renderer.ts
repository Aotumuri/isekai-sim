// Paints a small political map of any recorded territory snapshot onto a 2D canvas, for the timeline and timelapse.
import { Delaunay } from "d3-delaunay";
import { NO_OWNER, type TerritoryHistory, type TerritorySnapshot } from "../sim/territory-history";
import type { MicroRegion } from "../worldgen/micro-region";
import { getNationColor } from "./nation-color";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";

/** Colour of open water. */
const SEA_RGB: readonly [number, number, number] = [15, 34, 54];
/** Colour of land that nobody owns. */
const WILD_RGB: readonly [number, number, number] = [74, 82, 92];
/** Brightness factor applied to a pixel on a border between two nations. */
const BORDER_SHADE = 0.55;
/** Brightness factor applied to nations that are not highlighted. */
const DIM_SHADE = 0.32;
/** Share of the relief that darkens or lightens the land. */
const RELIEF_STRENGTH = 0.28;

/** Handle returned by createTerritoryMapRenderer. */
export interface TerritoryMapRenderer {
  /** Canvas width in pixels. */
  width: number;
  /** Canvas height in pixels. */
  height: number;
  /**
   * Paints a snapshot.
   *
   * @param context Context of a canvas with the renderer's width and height.
   * @param history History the snapshot belongs to.
   * @param snapshot Snapshot to paint.
   * @param highlightNationId Nation to emphasise; every other nation is dimmed.
   */
  draw: (context: CanvasRenderingContext2D, history: TerritoryHistory, snapshot: TerritorySnapshot, highlightNationId?: NationId | null) => void;
}

/**
 * Prepares a renderer: every pixel is matched once to its district, so painting a snapshot is a single pass.
 *
 * @param world World whose geography is painted.
 * @param width Canvas width in pixels; the height follows the world's aspect ratio.
 * @returns The renderer.
 */
export function createTerritoryMapRenderer(world: WorldState, width: number): TerritoryMapRenderer {
  const height = Math.max(1, Math.round((width * world.height) / world.width));
  const mesoIndexById = new Map(world.mesoRegions.map((region, index) => [region.id, index]));
  const micros = world.microRegions;
  const delaunay = Delaunay.from(micros, (micro: MicroRegion) => micro.site.x, (micro: MicroRegion) => micro.site.y);
  let landMin = Infinity;
  let landMax = -Infinity;
  for (const micro of micros) {
    if (micro.isSea) continue;
    landMin = Math.min(landMin, micro.elevation);
    landMax = Math.max(landMax, micro.elevation);
  }
  const landRange = Math.max(1e-6, landMax - landMin);
  const mesoOfPixel = new Int32Array(width * height).fill(-1);
  const reliefOfPixel = new Float32Array(width * height);
  const isSeaPixel = new Uint8Array(width * height);
  const scale = world.width / width;
  let hint = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      hint = delaunay.find((x + 0.5) * scale, (y + 0.5) * scale, hint);
      const micro = micros[hint]!;
      const index = y * width + x;
      if (micro.isSea || micro.mesoRegionId === null) { isSeaPixel[index] = 1; continue; }
      mesoOfPixel[index] = mesoIndexById.get(micro.mesoRegionId) ?? -1;
      reliefOfPixel[index] = (micro.elevation - landMin) / landRange;
    }
  }
  const image = new ImageData(width, height);
  const unpack = (color: number): [number, number, number] => [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  return {
    width,
    height,
    draw: (context, history, snapshot, highlightNationId = null) => {
      const highlightCode = highlightNationId ? history.nationIds.indexOf(highlightNationId) + 1 : 0;
      const nationRgb = history.nationIds.map((id) => unpack(getNationColor(id, world)));
      const ownerOfPixel = new Uint16Array(width * height);
      for (let index = 0; index < ownerOfPixel.length; index += 1) {
        const meso = mesoOfPixel[index]!;
        ownerOfPixel[index] = meso >= 0 ? snapshot.owners[meso] ?? NO_OWNER : NO_OWNER;
      }
      const data = image.data;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const index = y * width + x;
          const owner = ownerOfPixel[index]!;
          const out = index * 4;
          let rgb = SEA_RGB;
          let shade = 1;
          if (!isSeaPixel[index]) {
            rgb = owner === NO_OWNER ? WILD_RGB : nationRgb[owner - 1] ?? WILD_RGB;
            shade = 1 - RELIEF_STRENGTH / 2 + reliefOfPixel[index]! * RELIEF_STRENGTH;
            if (highlightCode > 0 && owner !== highlightCode) shade *= DIM_SHADE;
            // Darken pixels where the owner changes toward the right or lower neighbour.
            const right = x + 1 < width ? ownerOfPixel[index + 1]! : owner;
            const below = y + 1 < height ? ownerOfPixel[index + width]! : owner;
            if ((right !== owner && owner !== NO_OWNER && right !== NO_OWNER) || (below !== owner && owner !== NO_OWNER && below !== NO_OWNER)) shade *= BORDER_SHADE;
          }
          data[out] = Math.min(255, rgb[0] * shade);
          data[out + 1] = Math.min(255, rgb[1] * shade);
          data[out + 2] = Math.min(255, rgb[2] * shade);
          data[out + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
    },
  };
}
