// Lets rich nations lend to friends at war and punishes borrowers who never repay.
import type { NationId } from "../worldgen/nation";
import { getCommerceState, recordCommerceHeadline } from "./commerce-state";
import { getRelation, hasTreaty } from "./diplomacy";
import { areFactionPartners } from "./factions";
import { isNationActive } from "./nation-active";
import { isTradeEmbargoed } from "./trade-embargo";
import type { WorldState } from "./world-state";

/** Treasury below which a nation at war seeks a loan, and the lender's required wealth. */
export const BORROW_BALANCE = 30;
export const LEND_BALANCE = 150;

/** Loan size limits: share of the lender's treasury and absolute ceiling. */
export const LOAN_LENDER_SHARE = 0.3;
export const LOAN_MAX = 60;

/** Interest multiplier, share of the borrower's treasury repaid each year, and years before default. */
export const STATE_LOAN_INTEREST = 1.2;
export const STATE_LOAN_REPAYMENT_SHARE = 0.4;
export const STATE_LOAN_DEFAULT_YEARS = 6;

/** Opinion a lender needs toward the borrower, and the grievance and opinion cost of a default. */
export const LENDER_MIN_OPINION = 50;
export const DEFAULT_GRIEVANCE = 30;
export const DEFAULT_OPINION_LOSS = 30;

/**
 * Runs the yearly loan market: repayments and defaults first, then new loans for poor nations at war.
 *
 * @param world World to update.
 */
export function updateStateLoans(world: WorldState): void {
  const state = getCommerceState(world);
  const byId = new Map(world.nations.map((nation) => [nation.id, nation]));
  for (const loan of [...state.loans]) {
    const borrower = byId.get(loan.borrowerId), lender = byId.get(loan.lenderId);
    const repay = borrower?.treasury ? Math.min(loan.debt, Math.max(0, borrower.treasury.balance) * STATE_LOAN_REPAYMENT_SHARE) : 0;
    if (borrower?.treasury && repay > 0) {
      borrower.treasury.balance -= repay;
      if (lender?.treasury) lender.treasury.balance += repay;
      loan.debt -= repay;
    }
    if (loan.debt < 1 || !borrower || !isNationActive(borrower)) { state.loans.splice(state.loans.indexOf(loan), 1); continue; }
    if (++loan.years < STATE_LOAN_DEFAULT_YEARS) continue;
    state.loans.splice(state.loans.indexOf(loan), 1);
    const relation = getRelation(world, loan.lenderId, loan.borrowerId);
    relation.grievance = Math.min(100, relation.grievance + DEFAULT_GRIEVANCE);
    relation.opinion = Math.max(-100, relation.opinion - DEFAULT_OPINION_LOSS);
    recordCommerceHeadline(world, "loan-default", [loan.borrowerId, loan.lenderId], [], `${loan.borrowerId} defaulted on its loan from ${loan.lenderId}.`);
  }
  const atWar = (id: NationId) => world.wars.some((war) => war.nationAId === id || war.nationBId === id);
  const lenders = world.nations.filter((nation) => isNationActive(nation) && !atWar(nation.id) && (nation.treasury?.balance ?? 0) >= LEND_BALANCE)
    .sort((a, b) => b.treasury!.balance - a.treasury!.balance || (a.id < b.id ? -1 : 1));
  const borrowers = world.nations.filter((nation) => isNationActive(nation) && nation.treasury && nation.treasury.balance < BORROW_BALANCE && atWar(nation.id) &&
    !state.loans.some((loan) => loan.borrowerId === nation.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const borrower of borrowers) {
    const lender = lenders.find((candidate) => candidate.treasury!.balance >= LEND_BALANCE && candidate.id !== borrower.id && !isTradeEmbargoed(world, candidate.id, borrower.id) &&
      getRelation(world, candidate.id, borrower.id).opinion >= LENDER_MIN_OPINION &&
      (hasTreaty(world, candidate.id, borrower.id, "alliance") || hasTreaty(world, candidate.id, borrower.id, "trade") || areFactionPartners(world, candidate.id, borrower.id)));
    if (!lender) continue;
    const amount = Math.min(LOAN_MAX, lender.treasury!.balance * LOAN_LENDER_SHARE);
    lender.treasury!.balance -= amount;
    borrower.treasury!.balance += amount;
    state.loans.push({ id: `loan-${state.nextLoan++}`, lenderId: lender.id, borrowerId: borrower.id, debt: amount * STATE_LOAN_INTEREST, years: 0 });
    const relation = getRelation(world, lender.id, borrower.id);
    relation.trust = Math.min(100, relation.trust + 5);
    recordCommerceHeadline(world, "war-loan", [lender.id, borrower.id], [String(Math.round(amount))], `${lender.id} lent ${Math.round(amount)} to ${borrower.id} for its war.`);
  }
}
