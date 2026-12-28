import { expect, test } from 'vitest';
import { accountTime } from './accountTime';
import { savings } from './Purchases';

test('UTC, offset and local service timestamps agree across midnight in Vietnam', () => {
  const expected = '2 Jan 2026, 01:15 (GMT+7)';
  for (const value of ['2026-01-01T18:15:00', '2026-01-01T18:15:00Z', '2026-01-02T01:15:00+07:00']) {
    expect(accountTime(value)).toBe(expected);
  }
  expect(accountTime('2026-01-01')).toBe('2026-01-01');
});

test('savings use purchased line amounts rather than current catalog prices', () => {
  const order = { orderId: 1, customerId: 1, createdBy: null, totalAmount: 180000, status: 'COMPLETED', createdAt: '' };
  const line = { orderId: 1, orderItemId: 1, variantId: 2, quantity: 2, unitPrice: 100000, subtotal: 200000 };
  expect(savings(order, [line])).toEqual({ subtotal: 200000, discount: 20000 });
  expect(savings({ ...order, totalAmount: 200000 }, [line]).discount).toBe(0);
});
