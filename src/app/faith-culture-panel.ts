// Shows religions, culture spheres and great people as a collapsible panel for passive observation.
import { countCultureDistricts, getCultureState } from "../sim/cultures";
import { getGreatPeople } from "../sim/great-people";
import { getNationName } from "../sim/nation-identity";
import { countReligionDistricts } from "../sim/religions";
import { POPULATION_GROUPS } from "../sim/regional-population";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";
import { tr, type MessageKey } from "./i18n";

const REFRESH_INTERVAL_TICKS = 30;
const MAX_PEOPLE_SHOWN = 6;
const KIND_KEYS: Readonly<Record<string, MessageKey>> = { scholar: "fcScholar", artist: "fcArtist", general: "fcGeneral", prophet: "fcProphet" };
const RELIGION_KIND_KEYS: Readonly<Record<string, MessageKey>> = { ancient: "fcKindAncient", prophecy: "fcKindProphecy", schism: "fcKindSchism" };

/**
 * Attaches the faith and culture panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to observe.
 * @returns A function that redraws the panel when enough time has passed.
 */
export function attachFaithCulturePanel(root: HTMLElement, world: WorldState): () => void {
  const panel = document.createElement("aside");
  panel.className = "ranking-panel records-panel faith-panel records-collapsed";
  const title = Object.assign(document.createElement("h3"), { className: "chronicle-title", textContent: tr("fcTitle"), title: tr("fcHint") });
  title.addEventListener("click", () => panel.classList.toggle("records-collapsed"));
  const body = document.createElement("div");
  body.className = "faith-body";
  panel.append(title, body);
  root.append(panel);
  const item = (text: string, nationId?: string) => {
    const li = Object.assign(document.createElement("li"), { textContent: text });
    if (nationId) { li.classList.add("chronicle-link"); li.addEventListener("click", () => selectMapNation(world, nationId as never)); }
    return li;
  };
  const section = (heading: string, items: HTMLElement[]) => {
    const wrapper = document.createElement("section");
    const list = Object.assign(document.createElement("ul"), { className: "records-list" });
    list.append(...items);
    wrapper.append(Object.assign(document.createElement("h4"), { textContent: heading }), list);
    return wrapper;
  };
  let lastTick = -Infinity;
  return () => {
    if (Math.abs(world.time.fastTick - lastTick) < REFRESH_INTERVAL_TICKS || panel.classList.contains("records-collapsed")) return;
    lastTick = world.time.fastTick;
    const sections: HTMLElement[] = [];
    if (world.religions) {
      const counts = countReligionDistricts(world.religions);
      const rows = [...world.religions.byId.values()].filter((religion) => counts.has(religion.id)).sort((a, b) => counts.get(b.id)! - counts.get(a.id)!)
        .map((religion) => item(`${tr("fcReligionLine", religion.name, counts.get(religion.id)!, Math.round(religion.zeal))}${religion.kind === "ancient" ? "" : ` (${tr(RELIGION_KIND_KEYS[religion.kind]!)})`}${religion.holyCity ? ` · ${tr("fcHolyCity", religion.holyCity.replace("meso-", ""))}` : ""}`));
      sections.push(section(tr("fcReligions"), rows));
    }
    const state = getCultureState(world);
    if (state.lastYear >= 0) {
      const districts = countCultureDistricts(world), nations = POPULATION_GROUPS.culture.map(() => 0);
      for (const culture of state.nationCulture.values()) nations[culture]! += 1;
      sections.push(section(tr("fcCultures"), POPULATION_GROUPS.culture.map((name, index) => ({ name, index })).sort((a, b) => districts[b.index]! - districts[a.index]!)
        .map(({ name, index }) => item(tr("fcCultureLine", name, districts[index]!, nations[index]!)))));
    }
    const people = getGreatPeople(world).list.filter((person) => person.kind !== "prophet").slice(-MAX_PEOPLE_SHOWN).reverse();
    sections.push(section(tr("fcPeople"), people.length ? people.map((person) => item(tr("fcPersonLine", person.name, tr(KIND_KEYS[person.kind]!), getNationName(world, person.nationId)), person.nationId)) : [item(tr("fcNoPeople"))]));
    body.replaceChildren(...sections);
  };
}
