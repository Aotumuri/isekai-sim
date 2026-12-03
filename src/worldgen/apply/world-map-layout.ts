import type { SeededRng } from "../../utils/seeded-rng";
import { createWorldMapIslandArcs } from "./world-map-island-arcs";
import { distanceFromShore } from "./landform-shore";
import type { ContinentalLayout, Gulf, Landform } from "./continental-layout";

export function createWorldMapLayout(rng: SeededRng): ContinentalLayout {
  const landforms: Landform[] = [];
  // Three to five major continents, plus a handful of mid-sized islands.
  const radii = [
    rng.range(0.23, 0.28),
    rng.range(0.16, 0.22),
    rng.range(0.12, 0.18),
    ...(rng.nextFloat() < 0.55 ? [rng.range(0.10, 0.15)] : []),
    ...Array.from({ length: rng.nextInt(3) + 2 }, () => rng.range(0.055, 0.115)),
  ];
  for (const radius of radii) {
    const shape = {
      rx: radius * rng.range(0.85, 1.06),
      ry: radius * rng.range(0.65, 1.18),
      orientation: rng.range(0, Math.PI),
      coastPhase: rng.range(0, 2 * Math.PI),
    };
    landforms.push(placeLandform(shape, landforms, rng));
  }
  const majors = landforms.slice(0, 3);
  // Archipelagos: tight groups of small islands in open water.
  for (let cluster = rng.nextInt(2) + 1; cluster > 0; cluster--) {
    const seed = placeLandform({ rx: 0.03, ry: 0.03 }, landforms, rng);
    for (let i = 3 + rng.nextInt(3); i > 0; i--) {
      const angle = rng.range(0, 2 * Math.PI), distance = rng.range(0.02, 0.075);
      const rx = rng.range(0.022, 0.042);
      landforms.push({ x: seed.x + Math.cos(angle) * distance, y: seed.y + Math.sin(angle) * distance, rx, ry: rx * rng.range(0.7, 1.3),
        orientation: rng.range(0, Math.PI), coastPhase: rng.range(0, 2 * Math.PI) });
    }
  }
  // Gulfs bite into the coasts of the biggest continents; some reach far enough inland to form inland seas.
  const gulfs: Gulf[] = majors.flatMap((land) => Array.from({ length: 1 + rng.nextInt(2) }, () => {
    const angle = rng.range(0, 2 * Math.PI), reach = rng.range(0.55, 0.9);
    const x = land.rx * reach * Math.cos(angle), y = land.ry * reach * Math.sin(angle);
    const cosine = Math.cos(land.orientation ?? 0), sine = Math.sin(land.orientation ?? 0);
    return { x: land.x + x * cosine - y * sine, y: land.y + x * sine + y * cosine, radius: rng.range(0.035, 0.07), depth: rng.range(0.5, 0.95) };
  }));
  return {
    flipX: false,
    flipY: false,
    landforms,
    gulfs,
    islandArcs: createWorldMapIslandArcs(landforms, rng),
    coastReliefScale: 0.64,
    minimumLandformStrength: 0.42,
    seaCeiling: () => Infinity,
  };
}

function placeLandform(shape: Omit<Landform, "x" | "y">, existing: Landform[], rng: SeededRng): Landform {
  const margin = 0.07 + Math.min(shape.rx, shape.ry) * 0.55;
  const sample = () => ({ ...shape, x: rng.range(margin, 1 - margin), y: rng.range(margin, 1 - margin) });
  let best = sample();
  // Once there is an ocean gap, keep the sampled position. This allows both
  // nearby pairs of continents and isolated ones without a fixed grid.
  const clearance = (candidate: Landform) => Math.min(...existing.map((land) =>
    distanceFromShore(land, candidate) + distanceFromShore(candidate, land) -
    Math.hypot(land.x - candidate.x, land.y - candidate.y)));
  let bestGap = clearance(best);
  for (let attempt = 0; attempt < 48 && bestGap < 0.065; attempt++) {
    const candidate = sample();
    const gap = clearance(candidate);
    if (gap > bestGap) {
      best = candidate;
      bestGap = gap;
    }
  }
  return best;
}
