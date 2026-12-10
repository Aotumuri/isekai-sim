// Reads which history overlays the viewer has switched off in the display settings (each is a body class).

/** Every history overlay that can be toggled. */
export const OVERLAYS = ["tradeLines", "capitalTrail", "armsLines", "allianceLines", "battleMarks", "eventMarks", "peakGhosts", "unrestRings", "publicWorks"] as const;

/** One overlay key. */
export type OverlayKey = (typeof OVERLAYS)[number];

/**
 * Returns the body class present while an overlay is switched off.
 *
 * @param overlay Overlay key.
 * @returns The class name.
 */
export function getOverlayOffClass(overlay: OverlayKey): string {
  return `overlay-${overlay}-off`;
}

/**
 * Tells whether an overlay should be drawn.
 *
 * @param overlay Overlay key.
 * @returns False while the viewer has switched it off.
 */
export function isOverlayOn(overlay: OverlayKey): boolean {
  return typeof document === "undefined" || !document.body.classList.contains(getOverlayOffClass(overlay));
}
