// Shows market prices, trade hubs, guilds, free companies and the economic mood so trade drama is visible at a glance.
import { detectUiLanguage, tr, translateMessage, type MessageKey } from "./i18n";
import { PRICED_RESOURCES, type PricedResource } from "../sim/commerce-state";
import { getNationName } from "../sim/nation-identity";
import { selectMapNation } from "../render/map-view-state";
import type { WorldState } from "../sim/world-state";

const REFRESH_INTERVAL_TICKS = 20;
const HUB_ROWS = 4;
const COMPANY_ROWS = 3;
const SPARK_CHARS = "▁▂▃▄▅▆▇█";
const SPARK_POINTS = 12;

const RESOURCE_KEYS: Readonly<Record<PricedResource, MessageKey>> = {
  steel: "resSteel", fuel: "resFuel", weapons: "resWeapons", copper: "resCopper", rubber: "resRubber", tungsten: "resTungsten", food: "resFood",
};

/**
 * Draws a text sparkline of recent multipliers.
 *
 * @param history Multipliers, oldest first.
 * @returns One block character per sample, scaled to the range 0.3 to 2.5.
 */
export function drawSparkline(history: readonly number[]): string {
  return history.slice(-SPARK_POINTS).map((value) => {
    const level = Math.round((Math.min(2.5, Math.max(0.3, value)) - 0.3) / 2.2 * (SPARK_CHARS.length - 1));
    return SPARK_CHARS[level]!;
  }).join("");
}

/** Adds a price row whose sparkline shrinks to fit, so long localized names never wrap the row. */
function addPriceLine(parent: HTMLElement, name: string, spark: string, value: string, className = ""): void {
  const line = Object.assign(document.createElement("div"), { className: `commerce-line commerce-price ${className}`.trim() });
  line.append(Object.assign(document.createElement("span"), { className: "commerce-price-name", textContent: name }),
    Object.assign(document.createElement("span"), { className: "commerce-spark", textContent: spark }),
    Object.assign(document.createElement("span"), { className: "commerce-price-value", textContent: value }));
  parent.append(line);
}

function addLine(parent: HTMLElement, text: string, className = "", onClick?: () => void, title = ""): void {
  const line = Object.assign(document.createElement("div"), { className: `commerce-line ${className}`.trim(), textContent: text, title });
  if (onClick) line.addEventListener("click", onClick);
  parent.append(line);
}

/**
 * Attaches the commerce panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to read.
 * @returns A function that refreshes the panel when enough world time has passed.
 */
export function attachCommercePanel(root: HTMLElement, world: WorldState): () => void {
  const language = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);
  const panel = document.createElement("aside");
  panel.className = "commerce-panel";
  const body = document.createElement("div");
  panel.append(Object.assign(document.createElement("h3"), { textContent: translateMessage(language, "commerceTitle") }),
    Object.assign(document.createElement("p"), { className: "panel-hint", textContent: translateMessage(language, "commerceHint") }), body);
  root.append(panel);
  let lastRefreshTick = -Infinity;
  let hadCommerce = false;
  return () => {
    if (Math.abs(world.time.fastTick - lastRefreshTick) < REFRESH_INTERVAL_TICKS && hadCommerce === !!world.commerce) return;
    hadCommerce = !!world.commerce;
    lastRefreshTick = world.time.fastTick;
    const commerce = world.commerce;
    panel.hidden = !commerce;
    if (!commerce) return;
    body.replaceChildren();
    for (const resource of PRICED_RESOURCES) {
      const price = commerce.prices[resource];
      const previous = price.history.at(-2) ?? price.multiplier;
      const trend = price.multiplier > previous + 0.02 ? "▲" : price.multiplier < previous - 0.02 ? "▼" : "▶";
      addPriceLine(body, translateMessage(language, RESOURCE_KEYS[resource]), drawSparkline(price.history), `${price.multiplier.toFixed(1)}x ${trend}`,
        price.alert === "surge" ? "commerce-surge" : price.alert === "crash" ? "commerce-crash" : "");
    }
    addLine(body, translateMessage(language, "commerceHubs"), "commerce-heading");
    const hubs = [...commerce.hubs.values()].sort((a, b) => b.traffic - a.traffic).slice(0, HUB_ROWS);
    if (!hubs.length) addLine(body, translateMessage(language, "commerceHubsEmpty"), "commerce-muted");
    for (const hub of hubs) {
      addLine(body, tr("commerceHubLine", hub.name, getNationName(world, hub.ownerId, "short"), Math.round(hub.tollPercent)) +
        (hub.blockadedBy ? translateMessage(language, "commerceBlockaded") : ""), hub.blockadedBy ? "commerce-crash commerce-click" : "commerce-click", () => selectMapNation(world, hub.ownerId));
    }
    if (commerce.guilds.length) {
      addLine(body, translateMessage(language, "commerceGuilds"), "commerce-heading");
      for (const guild of [...commerce.guilds].sort((a, b) => b.wealth - a.wealth).slice(0, HUB_ROWS)) {
        addLine(body, tr("commerceGuildLine", guild.hubName, Math.round(guild.wealth), Math.round(guild.influence)), "commerce-click", () => selectMapNation(world, guild.nationId));
      }
    }
    if (commerce.companies.length) {
      addLine(body, translateMessage(language, "commerceCompanies"), "commerce-heading");
      for (const company of commerce.companies.slice(0, COMPANY_ROWS)) {
        addLine(body, tr("commerceCompanyLine", company.name, company.strength, company.employerId ? getNationName(world, company.employerId, "short") : translateMessage(language, "commerceCompanyFree")),
          "commerce-click", company.employerId ? () => selectMapNation(world, company.employerId!) : undefined);
      }
    }
    addLine(body, tr("commerceTotals", commerce.customsUnions.size, commerce.loans.length, commerce.raidLosses), "commerce-muted");
    const phases = [...commerce.economies.values()];
    if (phases.length) {
      addLine(body, translateMessage(language, "commerceEconomy"), "commerce-heading");
      addLine(body, tr("commerceEconomyLine", phases.filter((e) => e.phase === "boom").length, phases.filter((e) => e.phase === "recession").length, phases.filter((e) => e.phase === "depression").length));
    }
  };
}
