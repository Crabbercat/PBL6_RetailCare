import type { CatalogProduct } from '../api/catalog';

export function canAddProduct(product: Pick<CatalogProduct, 'variant_id' | 'price' | 'quantity'>) {
  return product.variant_id !== null && product.price !== null && Number.isInteger(product.quantity) && product.quantity > 0;
}

export function matchesCatalogSearch(product: Pick<CatalogProduct, 'name' | 'brand' | 'sku'>, query: string) {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return true;
  return `${product.name} ${product.brand ?? ''} ${product.sku ?? ''}`.toLocaleLowerCase().includes(normalized);
}
