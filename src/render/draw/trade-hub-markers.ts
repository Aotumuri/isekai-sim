// Draws a golden ring around every trade hub (red while blockaded) and the shipments in transit between nations.
import { Graphics, Text, type Container } from "pixi.js";
import { clearLayer } from "../clear-layer";
import type { MesoRegion } from "../../worldgen/meso-region";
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
  const hubs = [...(world.commerce?.hubs.values() ?? [])].map((hub) => `${hub.regionId}:${hub.ownerId}:${hub.blockadedBy ? 1 : 0}`).join("|");
  const deals = (world.internationalTrade?.deals ?? []).filter((deal) => deal.status === "in-transit").map((deal) => deal.id).join(",");
  return `${hubs}#${deals}#${world.time.slowTick}`;
}

/** Shipment route colors: sea lanes and land roads. */
const SEA_ROUTE_COLOR = 0x6fc3ff;
const LAND_ROUTE_COLOR = 0xe0c890;

/** Draws every shipment in transit as a faint route line with a dot at its estimated position. */
function drawShipments(graphics: Graphics, world: WorldState, meso: ReadonlyMap<string, MesoRegion>): void {
  for (const deal of world.internationalTrade?.deals ?? []) {
    if (deal.status !== "in-transit") continue;
    const points = deal.route.regionIds.map((id) => meso.get(id)?.center).filter((point): point is NonNullable<typeof point> => !!point);
    if (points.length < 2) continue;
    const color = deal.route.maritime ? SEA_ROUTE_COLOR : LAND_ROUTE_COLOR;
    graphics.lineStyle(2, color, 0.45);
    graphics.moveTo(points[0]!.x, points[0]!.y);
    for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
    const total = Math.max(3, Math.ceil(deal.route.regionIds.length * 1.5));
    const progress = Math.min(1, Math.max(0, 1 - (deal.arrivesAtSlowTick - world.time.slowTick) / total));
    const position = progress * (points.length - 1), index = Math.min(points.length - 2, Math.floor(position)), local = position - index;
    const from = points[index]!, to = points[index + 1]!;
    graphics.lineStyle(1.5, 0x101820, 1);
    graphics.beginFill(color, 1);
    graphics.drawCircle(from.x + (to.x - from.x) * local, from.y + (to.y - from.y) * local, 4);
    graphics.endFill();
  }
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
    drawShipments(graphics, world, meso);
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
