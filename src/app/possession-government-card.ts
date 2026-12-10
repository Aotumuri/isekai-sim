// Builds the possession deck's government section: policy, food, treasury, army, research and factions as folding cards.
import { getMapView } from "../render/map-view-state";
import { getPlayerNation } from "../sim/player-nation";
import { EQUIPMENT_FAMILIES, getResearchPortfolio, type EquipmentFamily, type ResearchPriority } from "../sim/research";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "../sim/world-state";
import { attachFactionControls } from "./faction-controls";
import { attachFoodControls } from "./food-controls";
import { attachMobilizationControls } from "./mobilization-controls";
import { attachPoliticsControls } from "./politics-controls";
import { attachTreasuryControls } from "./treasury-controls";
import { tr } from "./i18n";
import type { MessageKey } from "./locales/en";
import { translateSimText } from "./event-translation";
import { getFamilyName } from "./ui-names";

const PRIORITIES: readonly [ResearchPriority, MessageKey][] = [["auto", "optAuto"], ["paused", "optPaused"], ["low", "optLow"], ["normal", "optNormal"], ["high", "optHigh"]];
const REFRESH_MS = 750;

/**
 * Attaches the government section. Each folding card reuses one of the ministry controls, bound to the possessed nation.
 *
 * @param host Element the section is appended to.
 * @param world World the controls change.
 * @returns A function that refreshes the open cards.
 */
export function attachPossessionGovernmentCard(host: HTMLElement, world: WorldState): () => void {
  const section = document.createElement("section");
  section.className = "possession-card possession-government";
  const parts: readonly [string, MessageKey][] = [["policy", "pcGovPolicy"], ["food", "pcGovFood"], ["treasury", "pcGovTreasury"], ["army", "pcGovArmy"], ["research", "pcGovResearch"], ["factions", "pcGovFactions"]];
  section.innerHTML = `<h3 data-title></h3>${parts.map(([id]) => `<details class="possession-gov" data-gov="${id}"><summary data-summary-${id}></summary><div data-body-${id}></div></details>`).join("")}<p role="status" data-feedback></p>`;
  host.append(section);
  const body = (id: string) => section.querySelector<HTMLElement>(`[data-body-${id}]`)!;
  const actor = (): NationId => getPlayerNation(world)?.nationId ?? ("" as NationId);
  const partner = (): NationId => (getMapView(world).targetNationId ?? actor());
  const feedback = (message: string) => { section.querySelector<HTMLElement>("[data-feedback]")!.textContent = translateSimText(message); };
  const nation = () => world.nations.find((item) => item.id === actor());

  const politics = attachPoliticsControls(body("policy"), world, actor, partner, feedback);
  const food = attachFoodControls(body("food"), world, actor, partner, feedback);
  const treasury = attachTreasuryControls(body("treasury"), world, actor, partner, feedback);
  const army = attachMobilizationControls(body("army"), world, actor, feedback);
  const factions = attachFactionControls(body("factions"), world, actor, feedback);

  // Research: one priority per equipment program.
  body("research").innerHTML = `<p class="possession-hint" data-research-note></p><div data-research-rows></div>`;
  const researchRows = body("research").querySelector<HTMLElement>("[data-research-rows]")!;
  const buildResearch = () => {
    researchRows.replaceChildren(...EQUIPMENT_FAMILIES.map((family: EquipmentFamily) => {
      const label = document.createElement("label");
      const select = document.createElement("select");
      for (const [value, key] of PRIORITIES) select.append(Object.assign(document.createElement("option"), { value, textContent: tr(key) }));
      select.value = getResearchPortfolio(world, actor(), family).priority ?? "auto";
      select.onchange = () => { getResearchPortfolio(world, actor(), family).priority = select.value as ResearchPriority; };
      label.append(`${getFamilyName(family)} `, select);
      return label;
    }));
  };
  const open = (id: string) => section.querySelector<HTMLDetailsElement>(`[data-gov="${id}"]`)!.open;
  let lastRender = -Infinity;
  let language = "";
  let researchOwner = "";

  return () => {
    if (!getPlayerNation(world)) return;
    const now = performance.now();
    if (now - lastRender < REFRESH_MS) return;
    lastRender = now;
    const current = nation();
    if (!current) return;
    if (language !== tr("pcGovTitle")) {
      language = tr("pcGovTitle");
      section.querySelector<HTMLElement>("[data-title]")!.textContent = language;
      for (const [id, key] of parts) section.querySelector<HTMLElement>(`[data-summary-${id}]`)!.textContent = tr(key);
      body("research").querySelector<HTMLElement>("[data-research-note]")!.textContent = tr("pcGovResearchNote");
      researchOwner = "";
    }
    if (open("policy")) politics.update(current);
    if (open("food")) food.update(current);
    if (open("treasury")) treasury.update(current);
    if (open("army")) army.update();
    if (open("factions")) factions.update();
    if (open("research") && researchOwner !== `${actor()}:${language}`) { researchOwner = `${actor()}:${language}`; buildResearch(); }
  };
}
