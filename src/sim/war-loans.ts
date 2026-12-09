// War loans: a rich friend lends cash to a poor nation at war, to be repaid with interest in yearly instalments once the debtor can afford them.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** One outstanding loan. */
export interface WarLoan {
  creditorId: NationId;
  debtorId: NationId;
  /** Cash still owed, interest included. */
  owed: number;
  /** Years in a row the debtor could not pay an instalment. */
  unpaidYears?: number;
}

/** Cash lent, and the interest factor added to what is owed. */
export const LOAN_AMOUNT = 400;
export const LOAN_INTEREST = 1.25;

/** Treasury below which a nation at war seeks a loan, and the surplus a lender must keep after lending. */
export const BORROWER_MAX_BALANCE = 600;
export const LENDER_MIN_BALANCE = 2000;

/** Opinion of the lender toward the borrower, and the opinion gained by the lender's friendship. */
export const LOAN_MIN_OPINION = 25;
export const LOAN_OPINION = 4;

/** Instalment paid each year when the debtor holds more than INSTALMENT_MIN_BALANCE. */
export const INSTALMENT = 120;
export const INSTALMENT_MIN_BALANCE = 800;

/** Unpaid years after which the debtor defaults, and the opinion the creditor loses. */
export const DEFAULT_AFTER_YEARS = 15;
export const DEFAULT_OPINION_PENALTY = 25;

/** Most loans outstanding in the world. */
export const MAX_LOANS = 6;

function isAtWar(world: WorldState, id: NationId): boolean {
  return world.wars.some((war) => war.nationAId === id || war.nationBId === id);
}

/**
 * Once a year collects instalments, writes off dead loans and lends to poor nations at war.
 *
 * @param world World to update.
 */
export function updateWarLoans(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.loanYear === year) return;
  world.loanYear = year;
  const loans = world.warLoans ??= [];
  for (const loan of [...loans]) {
    const creditor = world.nations.find((nation) => nation.id === loan.creditorId), debtor = world.nations.find((nation) => nation.id === loan.debtorId);
    const dead = !creditor || !debtor || !isNationActive(creditor) || !isNationActive(debtor) ||
      world.wars.some((war) => (war.nationAId === loan.creditorId && war.nationBId === loan.debtorId) || (war.nationAId === loan.debtorId && war.nationBId === loan.creditorId));
    if (dead) { loans.splice(loans.indexOf(loan), 1); continue; }
    if (!debtor.treasury || !creditor.treasury) continue;
    if (debtor.treasury.balance < INSTALMENT_MIN_BALANCE) {
      loan.unpaidYears = (loan.unpaidYears ?? 0) + 1;
      if (loan.unpaidYears >= DEFAULT_AFTER_YEARS) {
        loans.splice(loans.indexOf(loan), 1);
        const relation = getRelation(world, creditor.id, debtor.id);
        relation.opinion = Math.max(-100, relation.opinion - DEFAULT_OPINION_PENALTY);
        world.loanDefaultCount = (world.loanDefaultCount ?? 0) + 1;
        recordSimulationEvent(world, { category: "trade", nationIds: [creditor.id, debtor.id],
          message: `Debt default: ${getNationName(world, debtor.id)} can never repay ${getNationName(world, creditor.id)}, and the loan is written off.` });
      }
      continue;
    }
    loan.unpaidYears = 0;
    const payment = Math.min(INSTALMENT, loan.owed);
    debtor.treasury.balance -= payment;
    creditor.treasury.balance += payment;
    loan.owed -= payment;
    if (loan.owed <= 0) {
      loans.splice(loans.indexOf(loan), 1);
      recordSimulationEvent(world, { category: "trade", nationIds: [creditor.id, debtor.id],
        message: `Loan repaid: ${getNationName(world, debtor.id)} settles its war debt to ${getNationName(world, creditor.id)}.` });
    }
  }
  if (loans.length >= MAX_LOANS) return;
  for (const debtor of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (loans.length >= MAX_LOANS) break;
    if (!isNationActive(debtor) || !debtor.treasury || debtor.treasury.balance >= BORROWER_MAX_BALANCE || !isAtWar(world, debtor.id)) continue;
    if (loans.some((loan) => loan.debtorId === debtor.id)) continue;
    const lender = world.nations.filter((nation) => nation.id !== debtor.id && isNationActive(nation) && nation.treasury && nation.treasury.balance >= LENDER_MIN_BALANCE + LOAN_AMOUNT &&
      !isAtWar(world, nation.id) && getRelation(world, nation.id, debtor.id).opinion >= LOAN_MIN_OPINION)
      .sort((a, b) => b.treasury!.balance - a.treasury!.balance || a.id.localeCompare(b.id))[0];
    if (!lender) continue;
    lender.treasury!.balance -= LOAN_AMOUNT;
    debtor.treasury.balance += LOAN_AMOUNT;
    loans.push({ creditorId: lender.id, debtorId: debtor.id, owed: LOAN_AMOUNT * LOAN_INTEREST });
    const relation = getRelation(world, lender.id, debtor.id);
    relation.opinion = Math.min(100, relation.opinion + LOAN_OPINION);
    world.loanCount = (world.loanCount ?? 0) + 1;
    recordEventMark(world, { kind: "treaty", fromId: lender.capitalMesoId, toId: debtor.capitalMesoId });
    recordSimulationEvent(world, { category: "trade", nationIds: [lender.id, debtor.id],
      message: `War loan: ${getNationName(world, lender.id)} lends ${LOAN_AMOUNT} to war-torn ${getNationName(world, debtor.id)}.` });
  }
}
