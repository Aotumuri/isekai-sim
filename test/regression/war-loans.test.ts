// Verifies war loans: a rich friend lends to a poor nation at war, the debt is repaid in instalments, and a feud cancels it.
import assert from "node:assert/strict";
import test from "node:test";
import { getRelation } from "../../src/sim/diplomacy";
import { createSimulationSettings } from "../../src/sim/simulation-settings";
import { BORROWER_MAX_BALANCE, DEFAULT_AFTER_YEARS, INSTALMENT_MIN_BALANCE, LENDER_MIN_BALANCE, LOAN_AMOUNT, LOAN_MIN_OPINION, updateWarLoans } from "../../src/sim/war-loans";
import { declareWar } from "../../src/sim/war-state";
import { createSeededWorld } from "../helpers/seeded-world";

function nextYear(world: ReturnType<typeof createSeededWorld>, year: number): void {
  world.time.slowTick = year * 36; world.time.fastTick = year * 365;
  updateWarLoans(world);
}

test("a rich friend lends to a nation at war, which repays in instalments", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [debtor, enemy, lender] = [world.nations[0]!, world.nations[1]!, world.nations[2]!];
  for (const nation of world.nations) nation.treasury!.balance = 0;
  debtor.treasury!.balance = BORROWER_MAX_BALANCE - 5;
  lender.treasury!.balance = LENDER_MIN_BALANCE + LOAN_AMOUNT + 500;
  getRelation(world, lender.id, debtor.id).opinion = LOAN_MIN_OPINION + 10;
  declareWar(world.wars, enemy.id, debtor.id, 0);
  nextYear(world, 1);
  assert.equal(world.warLoans?.length, 1);
  assert.equal(debtor.treasury!.balance, BORROWER_MAX_BALANCE - 5 + LOAN_AMOUNT);
  const lenderBalance = lender.treasury!.balance;
  assert(debtor.treasury!.balance >= INSTALMENT_MIN_BALANCE);
  nextYear(world, 2);
  assert(lender.treasury!.balance > lenderBalance, "an instalment is repaid");
  for (let year = 3; year < 20; year++) { debtor.treasury!.balance += 1000; nextYear(world, year); }
  assert.equal(world.warLoans?.length, 0);
  assert((world.events ?? []).some((event) => event.message.startsWith("Loan repaid: ")));
});

test("a debtor that never pays defaults and the creditor resents it", () => {
  const world = createSeededWorld({ quick: true });
  world.settings = createSimulationSettings({ politicalTurbulenceEnabled: true, diplomacyEnabled: true });
  const [debtor, creditor] = [world.nations[0]!, world.nations[1]!];
  world.wars = [];
  world.warLoans = [{ creditorId: creditor.id, debtorId: debtor.id, owed: 500 }];
  debtor.treasury!.balance = 0;
  const relation = getRelation(world, creditor.id, debtor.id);
  relation.opinion = 30;
  for (let year = 1; year <= DEFAULT_AFTER_YEARS; year++) nextYear(world, year);
  assert.equal(world.warLoans?.length, 0);
  assert(relation.opinion < 30);
  assert((world.events ?? []).some((event) => event.message.startsWith("Debt default: ")));
});
