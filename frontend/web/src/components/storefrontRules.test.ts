import { describe, expect, it } from 'vitest';
import { canAddProduct, matchesCatalogSearch } from './storefrontRules';

const product = { variant_id: 7, price: 125000, quantity: 3, name: 'Nova Phone', brand: 'RetailCare', sku: 'NOVA-7' };

describe('storefront purchase rules', () => {
  it('requires a variant, price and positive stock before adding to cart', () => {
    expect(canAddProduct(product)).toBe(true);
    expect(canAddProduct({ ...product, variant_id: null })).toBe(false);
    expect(canAddProduct({ ...product, price: null })).toBe(false);
    expect(canAddProduct({ ...product, quantity: 0 })).toBe(false);
  });

  it('searches product name, brand and SKU case-insensitively', () => {
    expect(matchesCatalogSearch(product, 'nova')).toBe(true);
    expect(matchesCatalogSearch(product, 'RETAILCARE')).toBe(true);
    expect(matchesCatalogSearch(product, 'nova-7')).toBe(true);
    expect(matchesCatalogSearch(product, 'missing')).toBe(false);
  });
});
