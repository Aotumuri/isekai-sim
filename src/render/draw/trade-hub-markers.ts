// Draws a golden ring around every trade hub, turning red while the hub is blockaded.
import { Graphics, Text, type Container } from "pixi.js";
import { clearLayer } from "../clear-layer";
import type { WorldState } from "../../sim/world-state";

const RING_RADIUS = 20;
const RING_WIDTH = 3;
const HUB_COLOR = 0xffd35a;
const BLOCKADE_COLOR = 0xff5a4a;
const COIN_RADIUS = 5;

/**
 * Builds a string that changes whenever a hub appears, vanishes, changes hands or is (un)blockaded.
 *
 * @param world World to read.
 * @returns A compact signature of every hub's visible state.
 */
export function getHubSignature(world: WorldState): string {
  return [...(world.commerce?.hubs.values() ?? [])].map((hub) => `${hub.regionId}:${hub.ownerId}:${hub.blockadedBy ? 1 : 0}`).join("|");
}

/**
 * Attaches the hub marker layer and returns its per-frame updater.
 *
 * @param layer Layer that receives the markers.
 * @param world World to read.
 * @returns A function that redraws the markers only when the hubs changed.
 */
export function attachTradeHubMarkers(layer: Container, world: WorldState): () => void {
  let lastSignature = "";
  const meso = new Map(world.mesoRegions.map((region) => [region.id, region]));
  return () => {
    const signature = getHubSignature(world);
    if (signature === lastSignature) return;
    lastSignature = signature;
    clearLayer(layer);
    const graphics = new Graphics();
    for (const hub of world.commerce?.hubs.values() ?? []) {
      const center = meso.get(hub.regionId)?.center;
      if (!center) continue;
      const color = hub.blockadedBy ? BLOCKADE_COLOR : HUB_COLOR;
      graphics.lineStyle(RING_WIDTH, color, 0.95);
      graphics.drawCircle(center.x, center.y, RING_RADIUS);
      graphics.lineStyle(1.5, 0x3a2a00, 1);
      graphics.beginFill(color, 1);
      graphics.drawCircle(center.x + RING_RADIUS * 0.7, center.y - RING_RADIUS * 0.7, COIN_RADIUS);
      graphics.endFill();
      const label = new Text(hub.name, { fontSize: 11, fill: color, stroke: 0x101820, strokeThickness: 3, fontFamily: "Noto Sans, sans-serif" });
      label.anchor.set(0.5, 0);
      label.position.set(center.x, center.y + RING_RADIUS + 2);
      layer.addChild(label);
    }
    layer.addChild(graphics);
  };
}
