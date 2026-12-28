import { afterEach, describe, expect, it, vi } from 'vitest';

describe('catalogAssetUrl', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
	});

	it('resolves storage paths against the configured API Gateway', async () => {
		vi.stubEnv('VITE_API_GATEWAY_URL', 'https://gateway.example');
		vi.resetModules();
		const { catalogAssetUrl } = await import('./baseUrls');

		expect(catalogAssetUrl('/storage/products/crawl/3.jpg'))
			.toBe('https://gateway.example/storage/products/crawl/3.jpg');
	});

	it('keeps absolute and non-root-relative image URLs unchanged', async () => {
		const { catalogAssetUrl } = await import('./baseUrls');

		expect(catalogAssetUrl('https://images.example/product.jpg')).toBe('https://images.example/product.jpg');
		expect(catalogAssetUrl('product.jpg')).toBe('product.jpg');
		expect(catalogAssetUrl(null)).toBeUndefined();
	});
});
