// Offers an optional, closed-by-default god-mode panel that invokes divine powers on the selected nation.
import { tr } from "./i18n";
import type { MessageKey } from "./locales/en";
import { getMapView } from "../render/map-view-state";
import { getNationName } from "../sim/nation-identity";
import { DIVINE_POWERS, DIVINE_POWER_COSTS, FAITH_CAP, getFaithPoints, invokeDivinePower, type DivinePower } from "../sim/divine-powers";
import type { WorldState } from "../sim/world-state";

const POWER_LABELS: Readonly<Record<DivinePower, MessageKey>> = {
  plague: "godPlague", earthquake: "godEarthquake", locusts: "godLocusts", "golden-age": "godGoldenAge",
  bounty: "godBounty", unrest: "godUnrest", calm: "godCalm", "smite-ruler": "godSmiteRuler", "incite-war": "godIncite", peace: "godPeace",
};

/**
 * Attaches the god-mode panel; it stays collapsed so a world left alone is never touched.
 *
 * @param root Element the panel is appended to.
 * @param world World the powers act on.
 * @returns A function that refreshes the panel's labels and enabled state.
 */
export function attachDivineControls(root: HTMLElement, world: WorldState): () => void {
  const panel = document.createElement("details");
  panel.className = "map-controls divine-controls";
  Object.assign(panel.style, { top: "auto", right: "auto", left: "12px", bottom: "12px", width: "230px" });
  panel.innerHTML = `<summary data-title></summary><p data-hint></p><p data-faith></p><p data-target></p><div data-powers></div>`;
  root.append(panel);
  const title = panel.querySelector<HTMLElement>("[data-title]")!;
  const hint = panel.querySelector<HTMLElement>("[data-hint]")!;
  const faith = panel.querySelector<HTMLElement>("[data-faith]")!;
  const target = panel.querySelector<HTMLElement>("[data-target]")!;
  const buttons = new Map<DivinePower, HTMLButtonElement>();
  for (const power of DIVINE_POWERS) {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => {
      const id = getMapView(world).selectedNationId;
      if (id) invokeDivinePower(world, id, power);
    };
    buttons.set(power, button);
    panel.querySelector("[data-powers]")!.append(button);
  }
  let shownKey = "";
  return () => {
    const points = getFaithPoints(world);
    const id = getMapView(world).selectedNationId;
    const nation = world.nations.find((item) => item.id === id);
    const key = `${id ?? ""}:${tr("godMode")}:${points}`;
    if (key === shownKey) return;
    shownKey = key;
    title.textContent = tr("godMode");
    hint.textContent = tr("godModeHint");
    faith.textContent = tr("godFaith", points, FAITH_CAP);
    target.textContent = nation ? getNationName(world, nation.id) : tr("godNoNation");
    for (const [power, button] of buttons) {
      button.textContent = `${tr(POWER_LABELS[power])} (${DIVINE_POWER_COSTS[power]})`;
      button.disabled = !nation || points < DIVINE_POWER_COSTS[power];
    }
  };
}
