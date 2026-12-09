// Runs the "?warmup" history simulation in time slices so the page stays responsive and shows progress.
import type { WorldState } from "../sim/world-state";
import { stepSimulationDay } from "../sim/update";
import { DAYS_PER_YEAR } from "../sim/time";
import { tr } from "./i18n";

/** Longest stretch of simulation run before yielding to the browser. */
const SLICE_BUDGET_MS = 40;

/**
 * Simulates `years` in-world years ahead of the first frame while showing a progress overlay.
 *
 * Args:
 *   world: The world to advance in place.
 *   years: Number of in-world years to simulate.
 *
 * Returns:
 *   A promise resolved once the final day has been simulated and the overlay removed.
 */
export function warmUpWorld(world: WorldState, years: number): Promise<void> {
  const totalDays = Math.ceil(years * DAYS_PER_YEAR);
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;" +
    "background:#10131a;color:#e8ecf4;font:16px sans-serif;z-index:1000";
  const label = document.createElement("div");
  const bar = document.createElement("progress");
  bar.max = totalDays;
  bar.value = 0;
  bar.style.width = "280px";
  overlay.append(label, bar);
  document.body.append(overlay);

  let day = 0;
  const updateLabel = (): void => {
    label.textContent = tr("warmupProgress", Math.floor(day / DAYS_PER_YEAR), Math.ceil(years));
    bar.value = day;
  };
  updateLabel();
  return new Promise((resolve) => {
    const runSlice = (): void => {
      const sliceEnd = performance.now() + SLICE_BUDGET_MS;
      while (day < totalDays && performance.now() < sliceEnd) {
        stepSimulationDay(world);
        day += 1;
      }
      updateLabel();
      if (day < totalDays) {
        window.setTimeout(runSlice, 0);
        return;
      }
      overlay.remove();
      resolve();
    };
    window.setTimeout(runSlice, 0);
  });
}
