import { returnAmount } from './returns';
﻿import { expect, test } from 'vitest';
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

test('return value follows item, quantity and discount without losing cents',()=>{
  const a={orderId:1,orderItemId:1,variantId:1,quantity:2,unitPrice:50,subtotal:100};
  const b={...a,orderItemId:2,quantity:1,unitPrice:30,subtotal:30};
  const rows=[a,b];
  expect(returnAmount(rows,b,117,0,1)).toBe(27);
  expect(returnAmount(rows,a,117,0,2)).toBe(90);
  expect(returnAmount(rows,a,117,1,2)).toBe(0);
  expect(returnAmount(rows,b,117,0,999)).toBe(0);
  expect(returnAmount(rows,a,115.73,0,1)+returnAmount(rows,a,115.73,1,1)+returnAmount(rows,b,115.73,0,1)).toBeCloseTo(115.73);
});
