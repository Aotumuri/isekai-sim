// Plays an expanding shockwave over a capital that has just fallen.
import { Graphics, type Container } from "pixi.js";
import type { Vec2 } from "../../utils/vector";

const DURATION_MS = 4200;
const RINGS = 3;
const MAX_RADIUS = 70;

/** Handle returned by createCapitalFallEffect. */
export interface CapitalFallEffect {
  /**
   * Starts a shockwave.
   *
   * @param center Capital position in world coordinates.
   * @param nowMs Wall-clock time in milliseconds.
   */
  trigger: (center: Vec2, nowMs: number) => void;
  /**
   * Redraws the running shockwaves.
   *
   * @param nowMs Wall-clock time in milliseconds.
   * @param zoom Current world scale, used to keep the lines a constant width on screen.
   */
  update: (nowMs: number, zoom: number) => void;
}

/**
 * Creates the effect on a layer.
 *
 * @param layer Container that receives the graphics.
 * @returns The handle that starts and advances shockwaves.
 */
export function createCapitalFallEffect(layer: Container): CapitalFallEffect {
  const graphics = new Graphics();
  layer.addChild(graphics);
  let waves: { center: Vec2; startedAt: number }[] = [];
  return {
    trigger: (center, nowMs) => { waves.push({ center, startedAt: nowMs }); },
    update: (nowMs, zoom) => {
      graphics.clear();
      waves = waves.filter((wave) => nowMs - wave.startedAt < DURATION_MS);
      const unit = 1 / Math.max(0.35, zoom);
      for (const wave of waves) {
        const progress = (nowMs - wave.startedAt) / DURATION_MS;
        for (let ring = 0; ring < RINGS; ring += 1) {
          const t = progress - ring * 0.18;
          if (t <= 0 || t >= 1) continue;
          graphics.lineStyle(3 * unit * (1 - t) + unit, 0xff3b2a, 0.9 * (1 - t));
          graphics.drawCircle(wave.center.x, wave.center.y, t * MAX_RADIUS * Math.max(1, unit * 0.8));
        }
        graphics.lineStyle(0);
        graphics.beginFill(0xffd0a0, 0.6 * (1 - progress));
        graphics.drawCircle(wave.center.x, wave.center.y, 5 * unit * (1 - progress) + unit);
        graphics.endFill();
      }
    },
  };
}
