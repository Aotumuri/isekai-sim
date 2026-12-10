// Shows all-time records of the world as a collapsible panel for passive observation.
import { createRecordBook, observeRecords } from "../sim/records";
import { formatLocalizedDate, getUiLanguage, tr } from "./i18n";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";

const REFRESH_INTERVAL_TICKS = 5;

/**
 * Attaches the records panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to observe.
 * @returns A function that updates the records and redraws when one changed.
 */
export function attachRecordsPanel(root: HTMLElement, world: WorldState): () => void {
  const book = createRecordBook();
  const panel = document.createElement("aside");
  panel.className = "ranking-panel records-panel records-collapsed";
  const title = Object.assign(document.createElement("h3"), { className: "chronicle-title", textContent: tr("recTitle"), title: tr("recHint") });
  title.addEventListener("click", () => panel.classList.toggle("records-collapsed"));
  const list = document.createElement("ul");
  list.className = "records-list";
  panel.append(title, list);
  root.append(panel);
  let lastTick = -Infinity;
  return () => {
    if (Math.abs(world.time.fastTick - lastTick) < REFRESH_INTERVAL_TICKS) return;
    lastTick = world.time.fastTick;
    if (!observeRecords(world, book) && list.childElementCount) return;
    const language = getUiLanguage();
    const rows: string[] = [];
    if (book.greatestPower) rows.push(tr("recPower", book.greatestPower.name, Math.round(book.greatestPower.share * 100), formatLocalizedDate(language, book.greatestPower.fastTick)));
    if (book.longestWar) rows.push(tr(book.longestWar.ongoing ? "recWarOngoing" : "recWar", book.longestWar.aggressorName, book.longestWar.defenderName, book.longestWar.days));
    if (book.longestPeace && book.longestPeace.days > 0) rows.push(tr(book.longestPeace.ongoing ? "recPeaceOngoing" : "recPeace", book.longestPeace.days));
    if (book.longestAlliance) rows.push(tr(book.longestAlliance.ongoing ? "recAllianceOngoing" : "recAlliance", book.longestAlliance.aName, book.longestAlliance.bName, book.longestAlliance.days));
    if (book.biggestSpoils) rows.push(tr("recSpoils", book.biggestSpoils.takerName, book.biggestSpoils.loserName, book.biggestSpoils.districts));
    if (book.mostTreaties) rows.push(tr("recTreaties", book.mostTreaties.name, book.mostTreaties.count));
    if (book.bitterestRivalry) rows.push(tr("recRivalry", book.bitterestRivalry.aName, book.bitterestRivalry.bName, book.bitterestRivalry.count));
    if (book.mostWars) rows.push(tr("recMostWars", book.mostWars.count, formatLocalizedDate(language, book.mostWars.fastTick)));
    if (book.oldestNation && book.oldestNation.days > 0) rows.push(tr("recOldest", book.oldestNation.name, book.oldestNation.days));
    if (book.mostWonders) rows.push(tr("recWonders", book.mostWonders.name, book.mostWonders.count));
    if (book.mostRelics) rows.push(tr("recRelics", book.mostRelics.name, book.mostRelics.count));
    if (book.topResearch) rows.push(tr("recResearch", book.topResearch.name, book.topResearch.total));
    if (book.mostNations) rows.push(tr("recNations", book.mostNations.count, formatLocalizedDate(language, book.mostNations.fastTick)));
    rows.push(tr("recCounts", book.warsDeclared, book.nationsFallen));
    list.replaceChildren(...rows.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    const powerRow = list.firstElementChild as HTMLElement | null;
    if (powerRow && book.greatestPower) {
      const nationId = book.greatestPower.nationId;
      powerRow.classList.add("chronicle-link");
      powerRow.addEventListener("click", () => selectMapNation(world, nationId));
    }
  };
}
