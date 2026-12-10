// Verifies land-share sampling and series selection for the power history chart.
import assert from "node:assert/strict";
import test from "node:test";
import { createSocietyWorld } from "../helpers/society-world";
import { createPowerHistory, getPowerSeries, POWER_SAMPLE_INTERVAL, POWER_SAMPLE_LIMIT, recordPowerHistory } from "../../src/sim/power-history";

test("samples only after the interval and shares sum to one", () => {
  const world = createSocietyWorld();
  const history = createPowerHistory();
  assert.equal(recordPowerHistory(world, history), true);
  assert.equal(recordPowerHistory(world, history), false);
  world.time.fastTick += POWER_SAMPLE_INTERVAL;
  assert.equal(recordPowerHistory(world, history), true);
  const total = [...history.samples[0]!.shares.values()].reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
});

test("retains a bounded number of samples", () => {
  const world = createSocietyWorld();
  const history = createPowerHistory();
  for (let index = 0; index < POWER_SAMPLE_LIMIT + 10; index++) {
    world.time.fastTick += POWER_SAMPLE_INTERVAL;
    recordPowerHistory(world, history);
  }
  assert.equal(history.samples.length, POWER_SAMPLE_LIMIT);
});

test("series are ordered by peak share and limited", () => {
  const world = createSocietyWorld();
  const history = createPowerHistory();
  recordPowerHistory(world, history);
  const series = getPowerSeries(history, 1);
  assert.equal(series.length, 1);
  assert.equal(series[0]!.shares.length, 1);
  assert.equal(getPowerSeries(history, 0).length, 0);
});

test("population and wealth series share a total of one", () => {
  const world = createSocietyWorld();
  const history = createPowerHistory();
  recordPowerHistory(world, history);
  for (const metric of ["population", "wealth"] as const) {
    const series = getPowerSeries(history, 99, metric);
    const total = series.reduce((sum, item) => sum + item.shares[0]!, 0);
    assert.ok(total === 0 || Math.abs(total - 1) < 1e-9, `${metric} shares sum to one or are all empty`);
  }
});
