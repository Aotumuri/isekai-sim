// Animates the contested border: dots stream both ways (attacker forward, defender counter-pressing) and a ring pulses at each contact.
import { Graphics, type Container } from "pixi.js";
import type { FrontLink } from "../front-links";
import type { NationId } from "../../worldgen/nation";

const MAX_ANIMATED_LINKS = 260;
const FLOW_PERIOD_MS = 1800;
const PULSE_PERIOD_MS = 1200;
const DOTS_PER_LINK = 3;

const LOSING_COLOR = 0x4aa8ff;
const EVEN_COLOR = 0xffb040;
const WINNING_COLOR = 0xff3b2a;

/**
 * Colours a contact by how the attacker is doing: blue when losing ground, amber when even, red when winning.
 *
 * @param momentum Value from -1 to 1.
 * @returns The colour as 0xRRGGBB.
 */
export function getMomentumColor(momentum: number): number {
  const t = Math.max(-1, Math.min(1, momentum));
  const [from, to, mix] = t < 0 ? [EVEN_COLOR, LOSING_COLOR, -t] : [EVEN_COLOR, WINNING_COLOR, t];
  const channel = (shift: number) => Math.round(((from >> shift) & 255) * (1 - mix) + ((to >> shift) & 255) * mix);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/**
 * Counts the dots of the defender's counter-stream: the better the attacker does, the thinner it gets, but it never vanishes.
 *
 * @param momentum The attacker's momentum from -1 to 1.
 * @returns Number of dots, 1 to 3.
 */
export function getCounterDotCount(momentum: number): number {
  if (momentum > 0.5) return 1;
  return momentum < -0.25 ? DOTS_PER_LINK : DOTS_PER_LINK - 1;
}

/** Handle returned by createFrontPulse. */
export interface FrontPulse {
  /**
   * Redraws the animation for the current frame.
   *
   * @param links Contacts to animate; pass an empty list to clear.
   * @param nowMs Wall-clock time in milliseconds.
   * @param zoom Current world scale, used to keep dots a constant size on screen.
   */
  update: (links: readonly FrontLink[], nowMs: number, zoom: number) => void;
}

/**
 * Creates the animation on a layer.
 *
 * @param layer Container that receives the graphics.
 * @param nationColor Resolves a nation's map colour.
 * @returns The handle that advances the animation.
 */
export function createFrontPulse(layer: Container, nationColor: (id: NationId) => number): FrontPulse {
  const graphics = new Graphics();
  layer.addChild(graphics);
  return {
    update: (links, nowMs, zoom) => {
      graphics.clear();
      if (!links.length) return;
      // Skip a stride of links on very large fronts to keep the frame cost flat.
      const stride = Math.max(1, Math.ceil(links.length / MAX_ANIMATED_LINKS));
      const unit = 1 / Math.max(0.35, zoom);
      const flow = (nowMs % FLOW_PERIOD_MS) / FLOW_PERIOD_MS;
      const pulse = (nowMs % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
      for (let index = 0; index < links.length; index += stride) {
        const link = links[index]!;
        const midX = (link.from.x + link.to.x) / 2;
        const midY = (link.from.y + link.to.y) / 2;
        const phase = (index * 0.37) % 1;
        const heat = getMomentumColor(link.momentum);
        graphics.lineStyle(2.4 * unit, heat, 0.22 + 0.18 * (1 - pulse));
        graphics.moveTo(link.from.x, link.from.y);
        graphics.lineTo(link.to.x, link.to.y);
        graphics.lineStyle(1.6 * unit, heat, 0.7 * (1 - pulse));
        graphics.drawCircle(midX, midY, (3 + pulse * 11) * unit);
        graphics.lineStyle(0);
        graphics.beginFill(0xffe2b0, 0.95);
        graphics.drawCircle(midX, midY, 2.4 * unit);
        graphics.endFill();
        const dx = link.to.x - link.from.x;
        const dy = link.to.y - link.from.y;
        const length = Math.hypot(dx, dy) || 1;
        // Offset sideways so the two opposing streams run side by side.
        const side = { x: (-dy / length) * 2.6 * unit, y: (dx / length) * 2.6 * unit };
        const attackerDots = link.momentum < -0.25 ? DOTS_PER_LINK - 1 : DOTS_PER_LINK;
        const defenderDots = getCounterDotCount(link.momentum);
        const drawStream = (nationId: NationId, count: number, forward: boolean, sign: number): void => {
          for (let dot = 0; dot < count; dot += 1) {
            const progress = (flow + dot / count + phase) % 1;
            const t = forward ? progress : 1 - progress;
            const x = link.from.x + dx * t + side.x * sign;
            const y = link.from.y + dy * t + side.y * sign;
            const alpha = 0.55 + 0.4 * Math.sin(progress * Math.PI);
            // A pale rim keeps the dot readable on top of its own nation's colour.
            graphics.beginFill(0xffffff, alpha);
            graphics.drawCircle(x, y, 3.3 * unit);
            graphics.endFill();
            graphics.beginFill(nationColor(nationId), alpha);
            graphics.drawCircle(x, y, 2.3 * unit);
            graphics.endFill();
          }
        };
        drawStream(link.fromNationId, attackerDots, true, 1);
        drawStream(link.toNationId, defenderDots, false, -1);
      }
    },
  };
}
