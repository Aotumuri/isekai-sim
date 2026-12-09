// Plays an expanding shockwave over a capital that has just fallen.
import { Graphics, type Container } from "pixi.js";
import type { Vec2 } from "../../utils/vector";

/** Look of a shockwave. */
export interface ShockwaveStyle {
  durationMs: number;
  rings: number;
  maxRadius: number;
  color: number;
}

/** The big red shockwave of a fallen capital. */
export const CAPITAL_STYLE: ShockwaveStyle = { durationMs: 4200, rings: 3, maxRadius: 70, color: 0xff3b2a };
/** A small ping where a district changed hands; the colour is the new owner's. */
export const CAPTURE_STYLE: Omit<ShockwaveStyle, "color"> = { durationMs: 1800, rings: 1, maxRadius: 26 };

/** Colours of the shockwave each map tool plays where it lands. */
export const TOOL_COLORS: Readonly<Record<string, number>> = {
  meteor: 0xff8a2a, flood: 0x3aa0ff, wildfire: 0xff4d1a, volcano: 0xd62a1f, blessing: 0xfff0a0, city: 0xffffff,
  sink: 0x2a4a66, raise: 0x7cc46a, settle: 0xc9a0ff, "found-nation": 0xffd24a, annex: 0xffd24a, ally: 0x6cf0a0, marry: 0xff9ad0, "declare-war": 0xff3b2a, monster: 0x9a1fd6, drought: 0xe0b040, rain: 0x4a90d9, blizzard: 0xdff3ff,
};

/** Handle returned by createCapitalFallEffect. */
export interface CapitalFallEffect {
  /**
   * Starts a shockwave.
   *
   * @param center Position in world coordinates.
   * @param nowMs Wall-clock time in milliseconds.
   * @param style Look of the wave; defaults to the capital shockwave.
   */
  trigger: (center: Vec2, nowMs: number, style?: ShockwaveStyle) => void;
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
  let waves: { center: Vec2; startedAt: number; style: ShockwaveStyle }[] = [];
  return {
    trigger: (center, nowMs, style = CAPITAL_STYLE) => { waves.push({ center, startedAt: nowMs, style }); },
    update: (nowMs, zoom) => {
      graphics.clear();
      waves = waves.filter((wave) => nowMs - wave.startedAt < wave.style.durationMs);
      const unit = 1 / Math.max(0.35, zoom);
      for (const wave of waves) {
        const { rings, maxRadius, color } = wave.style;
        const progress = (nowMs - wave.startedAt) / wave.style.durationMs;
        for (let ring = 0; ring < rings; ring += 1) {
          const t = progress - ring * 0.18;
          if (t <= 0 || t >= 1) continue;
          graphics.lineStyle(3 * unit * (1 - t) + unit, color, 0.9 * (1 - t));
          graphics.drawCircle(wave.center.x, wave.center.y, t * maxRadius * Math.max(1, unit * 0.8));
        }
        graphics.lineStyle(0);
        graphics.beginFill(0xffd0a0, 0.6 * (1 - progress));
        graphics.drawCircle(wave.center.x, wave.center.y, 5 * unit * (1 - progress) + unit);
        graphics.endFill();
      }
    },
  };
}
