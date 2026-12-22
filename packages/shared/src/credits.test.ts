import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_MONTHLY_SHARE_CENTS,
  addMonths,
  buildReceiptFileName,
  calculateMonthsCredited,
  computeBalanceSummary,
  countMonthsInclusive,
} from './index.js';

describe('calculateMonthsCredited (R$ 6.81 baseline)', () => {
  it('calculates exact 1 month for 681 cents', () => {
    assert.equal(calculateMonthsCredited(681, INITIAL_MONTHLY_SHARE_CENTS), 1);
  });

  it('calculates exact 3 months for 2043 cents', () => {
    assert.equal(calculateMonthsCredited(2043, INITIAL_MONTHLY_SHARE_CENTS), 3);
  });

  it('calculates fractional months rounded to 4 decimals for 1000 cents', () => {
    assert.equal(calculateMonthsCredited(1000, INITIAL_MONTHLY_SHARE_CENTS), 1.4684);
  });

  it('rejects non-positive or non-integer amounts', () => {
    assert.throws(() => calculateMonthsCredited(0, 681));
    assert.throws(() => calculateMonthsCredited(-681, 681));
    assert.throws(() => calculateMonthsCredited(6.81, 681));
  });
});

describe('computeBalanceSummary', () => {
  it('handles fractional advance payment (1000 cents = 1.4684 months, 0 due)', () => {
    const summary = computeBalanceSummary({
      totalMonthsCredited: 1.4684,
      monthsDue: 0,
      currentUnitPriceCents: 681,
      joinedMonth: '2026-01-01',
    });

    assert.equal(summary.status, 'ahead');
    assert.equal(summary.fullMonthsBalance, 1);
    assert.equal(summary.residualCents, 319);
    assert.equal(summary.paidUntilMonth, '2026-01-01');
  });

  it('handles exact up-to-date balance', () => {
    const summary = computeBalanceSummary({
      totalMonthsCredited: 3,
      monthsDue: 3,
      currentUnitPriceCents: 681,
      joinedMonth: '2026-01-01',
    });

    assert.equal(summary.status, 'up_to_date');
    assert.equal(summary.fullMonthsBalance, 0);
    assert.equal(summary.residualCents, 0);
    assert.equal(summary.paidUntilMonth, '2026-03-01');
  });

  it('handles overdue negative balance', () => {
    const summary = computeBalanceSummary({
      totalMonthsCredited: 1,
      monthsDue: 3,
      currentUnitPriceCents: 681,
      joinedMonth: '2026-01-01',
    });

    assert.equal(summary.status, 'overdue');
    assert.equal(summary.creditBalanceMonths, -2);
    assert.equal(summary.fullMonthsBalance, -2);
    assert.equal(summary.paidUntilMonth, '2026-01-01');
  });
});

describe('date and filename helpers', () => {
  it('counts calendar months inclusively', () => {
    assert.equal(countMonthsInclusive('2026-01-01', '2026-01-15'), 1);
    assert.equal(countMonthsInclusive('2026-01-01', '2026-06-01'), 6);
    assert.equal(countMonthsInclusive('2026-07-01', '2026-06-01'), 0);
  });

  it('adds months across year boundaries', () => {
    assert.equal(addMonths('2026-11-01', 3), '2027-02-01');
  });

  it('sanitizes member name and formats Drive receipt filename', () => {
    assert.equal(
      buildReceiptFileName('2026-12-22', 'João Silva', 2043, 'pdf'),
      '2026-12-22_Joao-Silva_R$20-43.pdf',
    );
  });
});
