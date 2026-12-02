// Coordinates the page layout so overlays never collide: one left drawer at a time, docks that step aside.

/** Class set on the body while the diplomacy and research drawer is open. */
export const DRAWER_OPEN_CLASS = "drawer-open";

/**
 * Mirrors the visibility of a drawer element onto the body so the stylesheet can rearrange the docks.
 *
 * @param drawer Element whose hidden attribute tells whether the drawer is open.
 */
export function bindDrawerState(drawer: HTMLElement): void {
  const sync = (): void => { document.body.classList.toggle(DRAWER_OPEN_CLASS, !drawer.hidden); };
  new MutationObserver(sync).observe(drawer, { attributes: true, attributeFilter: ["hidden"] });
  sync();
}
