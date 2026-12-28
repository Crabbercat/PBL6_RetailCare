import { describe, expect, it } from 'vitest';
import { errorMessage, invalidData, readApi } from './errorMessages';

describe('Customer-facing API errors', () => {
  it.each([400, 401, 402, 403, 404, 405, 408, 409, 410, 413, 415, 422, 429, 451, 500, 502, 503, 504, 599])(
    'does not expose diagnostics for %i', async status => {
      const response = new Response('<html>SQL exception: confidential</html>', { status });
      const message = errorMessage(status);
      expect(message).not.toMatch(/\d{3}|SQL|html|confidential|HTTP/);
      expect(message.length).toBeGreaterThan(20);
      await expect(readApi(response, '/')).rejects.toThrow(message);
    });

  it('uses the action and most specific resource', () => {
    expect(errorMessage(401, 'login')).toContain('password');
    expect(errorMessage(409, 'register')).toContain('email');
    expect(errorMessage(404, '/orders/12/payments?limit=2')).toContain('payment');
    expect(errorMessage(404, '/orders/12')).toContain('order');
    expect(errorMessage(402)).toContain('Payment');
    expect(errorMessage(409, '/checkout')).toContain('checkout');
  });

  it('distinguishes malformed responses from successful empty writes', async () => {
    await expect(readApi(new Response('<html>'), '/')).rejects.toThrow(invalidData);
    await expect(readApi(new Response(''), '/', 'void')).resolves.toBeUndefined();
    await expect(readApi(new Response(null, { status: 204 }), '/', 'null')).resolves.toBeNull();
  });
});
