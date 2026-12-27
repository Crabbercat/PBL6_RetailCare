import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInventoryTransaction } from './inventory';

describe('Inventory API', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('sends stock transactions in the API contract format and accepts an empty 201', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createInventoryTransaction({
      warehouseId: 1, variantId: 900001, quantity: 2, type: 'IN', idempotencyKey: 'web-stock:test',
    })).resolves.toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url as string).pathname).toBe('/api/inventory/transactions');
    expect(JSON.parse(init.body as string)).toEqual({
      warehouse_id: 1, variant_id: 900001, quantity: 2, type: 'IN', idempotency_key: 'web-stock:test',
    });
  });
});
