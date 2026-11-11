import { catalogApiUrl, inventoryApiUrl, procurementApiUrl } from './baseUrls';
export type InventoryRow = { inventoryId: number; warehouseId: number; variantId: number; quantity: number };
export type InventoryTransaction = { warehouseId: number; variantId: number; quantity: number; type: 'IN' | 'OUT' };
export type InventoryTable = 'categories' | 'products' | 'product_variants' | 'product_prices' | 'warehouses' | 'inventory' | 'inventory_transactions' | 'suppliers' | 'purchase_orders' | 'purchase_order_items';
async function request<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, { headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, ...init }); if (!response.ok) throw new Error((await response.text()) || `Inventory API failed (${response.status})`); if (response.status === 204) return undefined as T; return response.json() as Promise<T>; }
export function listInventory() { return request<InventoryRow[]>(inventoryApiUrl('/api/v1/inventory')); }
export function createInventoryTransaction(transaction: InventoryTransaction) { return request<void>(inventoryApiUrl('/api/v1/inventory/transactions'), { method: 'POST', body: JSON.stringify(transaction) }); }
const resourceUrls: Record<InventoryTable, string> = {
  categories: catalogApiUrl('/categories'),
  products: catalogApiUrl('/products'),
  product_variants: catalogApiUrl('/product_variants'),
  product_prices: catalogApiUrl('/product_prices'),
  warehouses: inventoryApiUrl('/api/v1/warehouses'),
  inventory: inventoryApiUrl('/api/v1/inventory'),
  inventory_transactions: inventoryApiUrl('/api/v1/inventory/transactions'),
  suppliers: procurementApiUrl('/suppliers'),
  purchase_orders: procurementApiUrl('/purchase_orders'),
  purchase_order_items: procurementApiUrl('/purchase_order_items'),
};
export function listInventoryTable(table: InventoryTable) { return request<Record<string, unknown>[]>(resourceUrls[table]); }
