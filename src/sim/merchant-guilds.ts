// Lets merchants of busy trade hubs organize into guilds that lend to wartime rulers, lobby for lower taxes and move when their hub falls.
import { COMMERCE_YEAR, getCommerceState, recordCommerceHeadline, type MerchantGuild, type TradeHub } from "./commerce-state";
import { isNationActive } from "./nation-active";
import { TAX_RATES } from "./treasury";
import type { WorldState } from "./world-state";

/** Hub traffic needed to found a guild. */
export const GUILD_FOUND_TRAFFIC = 180;

/** Treasury balance below which a warring owner takes a guild loan. */
export const LOAN_TREASURY_LIMIT = 40;

/** Share of the guild's wealth lent, and the loan ceiling. */
export const LOAN_WEALTH_SHARE = 0.6;
export const LOAN_CEILING = 90;

/** Repayment multiplier (interest) and the share of the owner's treasury that repays each year. */
export const LOAN_INTEREST = 1.15;
export const LOAN_REPAYMENT_SHARE = 0.4;

/** Unpaid years after which the guild declares the debt in default. */
export const LOAN_DEFAULT_YEARS = 5;

/** Influence that lets a guild lobby for a lower tax rate, and the cooldown between lobbies. */
export const LOBBY_INFLUENCE = 65;
export const LOBBY_COOLDOWN = COMMERCE_YEAR * 5;

/** Years a guild survives without a hub before it dissolves. */
export const HOMELESS_YEARS = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Returns the guild based in a nation, if any.
 *
 * @param world World to read.
 * @param nationId Host nation to look up.
 * @returns The wealthiest guild of the nation, or undefined.
 */
export function getNationGuild(world: WorldState, nationId: string): MerchantGuild | undefined {
  return (world.commerce?.guilds ?? []).filter((guild) => guild.nationId === nationId).sort((a, b) => b.wealth - a.wealth)[0];
}

function findFreeHub(world: WorldState): TradeHub | undefined {
  const state = getCommerceState(world);
  const taken = new Set(state.guilds.map((guild) => guild.regionId));
  return [...state.hubs.values()].filter((hub) => !taken.has(hub.regionId) && !hub.blockadedBy)
    .sort((a, b) => b.traffic - a.traffic || (a.regionId < b.regionId ? -1 : 1))[0];
}

/**
 * Reviews every guild once a year: founds new ones, collects wealth, runs loans and lobbying, and relocates or dissolves homeless guilds.
 *
 * @param world World to update.
 */
export function updateMerchantGuilds(world: WorldState): void {
  const state = getCommerceState(world);
  for (const guild of [...state.guilds]) {
    const hub = state.hubs.get(guild.regionId);
    if (hub) {
      guild.homelessYears = 0;
      if (hub.ownerId !== guild.nationId) { guild.nationId = hub.ownerId; guild.debt = 0; guild.debtYears = 0; }
      guild.wealth += hub.traffic * 0.15;
      guild.influence = clamp(guild.influence + (hub.blockadedBy ? -4 : 3), 0, 100);
      continue;
    }
    guild.influence = clamp(guild.influence - 8, 0, 100);
    if (++guild.homelessYears < 1) continue;
    const refuge = findFreeHub(world);
    if (refuge) {
      guild.regionId = refuge.regionId;
      guild.nationId = refuge.ownerId;
      guild.hubName = refuge.name;
      guild.wealth *= 0.7;
      guild.debt = 0;
      guild.debtYears = 0;
      guild.homelessYears = 0;
      recordCommerceHeadline(world, "guild-moved", [refuge.ownerId], [refuge.name], `The merchants' guild moved to ${refuge.name} in ${refuge.ownerId}.`);
    } else if (guild.homelessYears >= HOMELESS_YEARS) {
      state.guilds.splice(state.guilds.indexOf(guild), 1);
      recordCommerceHeadline(world, "guild-dissolved", [guild.nationId], [guild.hubName], `The merchants' guild of ${guild.hubName} dissolved with its hub.`);
    }
  }
  for (const hub of [...state.hubs.values()].sort((a, b) => b.traffic - a.traffic)) {
    if (hub.traffic < GUILD_FOUND_TRAFFIC || hub.blockadedBy || state.guilds.some((guild) => guild.regionId === hub.regionId || guild.nationId === hub.ownerId)) continue;
    state.guilds.push({ id: `guild-${state.nextGuild++}`, hubName: hub.name, regionId: hub.regionId, nationId: hub.ownerId, wealth: hub.traffic * 0.3,
      influence: 20, debt: 0, debtYears: 0, foundedSlowTick: world.time.slowTick, lobbyCooldownUntil: 0, homelessYears: 0 });
    recordCommerceHeadline(world, "guild-founded", [hub.ownerId], [hub.name], `Merchants of ${hub.name} in ${hub.ownerId} founded a guild.`);
  }
  for (const guild of state.guilds) runGuildPolitics(world, guild);
}

function runGuildPolitics(world: WorldState, guild: MerchantGuild): void {
  const nation = world.nations.find((item) => item.id === guild.nationId);
  const treasury = nation?.treasury;
  if (!nation || !treasury || !isNationActive(nation)) return;
  const atWar = world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id);
  if (guild.debt > 0) {
    const repay = Math.min(guild.debt, Math.max(0, treasury.balance) * LOAN_REPAYMENT_SHARE);
    treasury.balance -= repay;
    guild.wealth += repay;
    guild.debt -= repay;
    if (guild.debt < 1) { guild.debt = 0; guild.debtYears = 0; guild.influence = clamp(guild.influence + 5, 0, 100); }
    else if (++guild.debtYears >= LOAN_DEFAULT_YEARS) {
      guild.influence = clamp(guild.influence - 30, 0, 100);
      guild.debt = 0;
      guild.debtYears = 0;
      recordCommerceHeadline(world, "guild-default", [nation.id], [guild.hubName], `${nation.id} defaulted on its debt to the guild of ${guild.hubName}.`);
      return;
    }
  } else if (atWar && treasury.balance < LOAN_TREASURY_LIMIT && guild.wealth >= 40) {
    const loan = Math.min(guild.wealth * LOAN_WEALTH_SHARE, LOAN_CEILING);
    guild.wealth -= loan;
    guild.debt = loan * LOAN_INTEREST;
    guild.influence = clamp(guild.influence + 10, 0, 100);
    treasury.balance += loan;
    recordCommerceHeadline(world, "guild-loan", [nation.id], [guild.hubName, String(Math.round(loan))], `The guild of ${guild.hubName} lent ${Math.round(loan)} to ${nation.id} for its war.`);
    return;
  }
  const rank = getTaxRateIndex(treasury.taxRate);
  if (guild.influence >= LOBBY_INFLUENCE && world.time.slowTick >= guild.lobbyCooldownUntil && rank > 0 && treasury.taxRate > 15) {
    treasury.taxRate = TAX_RATES[rank - 1]!;
    guild.lobbyCooldownUntil = world.time.slowTick + LOBBY_COOLDOWN;
    guild.influence = clamp(guild.influence - 15, 0, 100);
    recordCommerceHeadline(world, "guild-lobby", [nation.id], [guild.hubName, String(treasury.taxRate)], `The guild of ${guild.hubName} won a tax cut to ${treasury.taxRate}% in ${nation.id}.`);
  }
}

function getTaxRateIndex(rate: number): number {
  return TAX_RATES.findIndex((item) => item === rate);
}
