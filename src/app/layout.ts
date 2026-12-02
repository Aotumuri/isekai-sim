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

/**
 * Hides right-side docks that would overlap the open drawer, and shows them again once there is room.
 * Docks keep their box (visibility only) so their position can still be measured.
 *
 * @param drawer The drawer element.
 * @param docks Elements that yield to the drawer when they collide with it.
 */
export function yieldDocksToDrawer(drawer: HTMLElement, docks: readonly HTMLElement[]): void {
  const open = !drawer.hidden;
  const drawerRect = open ? drawer.getBoundingClientRect() : null;
  for (const dock of docks) {
    const rect = dock.getBoundingClientRect();
    const collides = !!drawerRect && rect.width > 0 && rect.left < drawerRect.right && rect.right > drawerRect.left && rect.top < drawerRect.bottom && rect.bottom > drawerRect.top;
    dock.classList.toggle("dock-yield", collides);
  }
}

/**
 * Hides a dock while any visible competitor overlaps it, for example the left column on narrow screens
 * once the nation sidebar pushes the right docks leftwards. The dock keeps its box so it can reappear.
 *
 * @param dock Element that steps aside.
 * @param competitors Elements that win the space; those already yielding are ignored.
 */
export function yieldDockToDocks(dock: HTMLElement, competitors: readonly HTMLElement[]): void {
  const rect = dock.getBoundingClientRect();
  const collides = rect.width > 0 && competitors.some((other) => {
    if (other.classList.contains("dock-yield")) return false;
    const box = other.getBoundingClientRect();
    return box.width > 0 && rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
  });
  dock.classList.toggle("dock-yield", collides);
}
