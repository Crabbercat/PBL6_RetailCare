import { catalogApiUrl, inventoryApiUrl } from './baseUrls';
import { authFetch } from './authFetch';
export type InventoryRow = { inventoryId: number; warehouseId: number; variantId: number; quantity: number };
export type InventoryTransaction = { warehouseId: number; variantId: number; quantity: number; type: 'IN' | 'OUT'; idempotencyKey: string };
export type InventoryTable = 'categories' | 'products' | 'product_variants' | 'product_prices' | 'warehouses' | 'inventory' | 'inventory_transactions' | 'suppliers' | 'purchase_orders' | 'purchase_order_items';
async function request<T>(url: string, init?: RequestInit): Promise<T> { const response = await authFetch(url, { headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, ...init }); if (!response.ok) throw new Error((await response.text()) || `Inventory API failed (${response.status})`); const body = await response.text(); return (body ? JSON.parse(body) : undefined) as T; }
export function listInventory() { return request<InventoryRow[]>(inventoryApiUrl('')); }
export function createInventoryTransaction(transaction: InventoryTransaction) { return request<void>(inventoryApiUrl('/transactions'), { method: 'POST', body: JSON.stringify({ warehouse_id: transaction.warehouseId, variant_id: transaction.variantId, quantity: transaction.quantity, type: transaction.type, idempotency_key: transaction.idempotencyKey }) }); }

// Readable by staff and managers, unlike the admin-only table used by listWarehouses.
export function listWarehouseOptions() { return request<{ warehouse_id: number; name: string; status: string | null }[]>(inventoryApiUrl('/warehouses')); }
export function listStockLevels() { return request<{ warehouse_id: number; variant_id: number; quantity: number }[]>(inventoryApiUrl('')); }
export function listCategories() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/categories')); }
export function listProducts() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/products')); }
export function listProductVariants() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/product_variants')); }
export function listProductPrices() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/product_prices')); }
export function listWarehouses() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/warehouses')); }
export function listInventoryRecords() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/inventory')); }
export function listInventoryTransactions() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/inventory_transactions')); }
export function listSuppliers() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/suppliers')); }
export function listPurchaseOrders() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/purchase_orders')); }
export function listPurchaseOrderItems() { return request<Record<string, unknown>[]>(catalogApiUrl('/admin/purchase_order_items')); }

export function listInventoryTable(table: InventoryTable) {
  switch (table) {
    case 'categories': return listCategories();
    case 'products': return listProducts();
    case 'product_variants': return listProductVariants();
    case 'product_prices': return listProductPrices();
    case 'warehouses': return listWarehouses();
    case 'inventory': return listInventoryRecords();
    case 'inventory_transactions': return listInventoryTransactions();
    case 'suppliers': return listSuppliers();
    case 'purchase_orders': return listPurchaseOrders();
    case 'purchase_order_items': return listPurchaseOrderItems();
  }
}

function createAdminRow(path: string, values: Record<string, unknown>) {
  return request<Record<string, unknown>>(catalogApiUrl(path), { method: 'POST', body: JSON.stringify(values) });
}
function updateAdminRow(path: string, id: number, values: Record<string, unknown>) {
  return request<Record<string, unknown>>(catalogApiUrl(`${path}/${id}`), { method: 'PUT', body: JSON.stringify(values) });
}
function deleteAdminRow(path: string, id: number) {
  return request<void>(catalogApiUrl(`${path}/${id}`), { method: 'DELETE' });
}

export function createCategory(values: Record<string, unknown>) { return createAdminRow('/admin/categories', values); }
export function createProduct(values: Record<string, unknown>) { return createAdminRow('/admin/products', values); }
export type NewVariant = { name: string; sku: string; price: number; image_url: string | null };
/** Saves the product, its variants and prices together, or nothing at all. */
export function createProductWithVariants(values: Record<string, unknown>, variants: NewVariant[]) { return createAdminRow('/admin/products/with-variants', { ...values, variants }); }
export function createProductVariant(values: Record<string, unknown>) { return createAdminRow('/admin/product_variants', values); }
export function createProductPrice(values: Record<string, unknown>) { return createAdminRow('/admin/product_prices', values); }
export function createWarehouse(values: Record<string, unknown>) { return createAdminRow('/admin/warehouses', values); }
export function createSupplier(values: Record<string, unknown>) { return createAdminRow('/admin/suppliers', values); }
export function createPurchaseOrder(values: Record<string, unknown>) { return createAdminRow('/admin/purchase_orders', values); }
export function createPurchaseOrderItem(values: Record<string, unknown>) { return createAdminRow('/admin/purchase_order_items', values); }

export function createInventoryTableRow(table: InventoryTable, values: Record<string, unknown>) {
  switch (table) {
    case 'categories': return createCategory(values);
    case 'products': return createProduct(values);
    case 'product_variants': return createProductVariant(values);
    case 'product_prices': return createProductPrice(values);
    case 'warehouses': return createWarehouse(values);
    case 'suppliers': return createSupplier(values);
    case 'purchase_orders': return createPurchaseOrder(values);
    case 'purchase_order_items': return createPurchaseOrderItem(values);
    default: throw new Error(`Create is not supported for ${table}`);
  }
}

export function updateInventoryTableRow(table: InventoryTable, id: number, values: Record<string, unknown>) {
  switch (table) {
    case 'categories': return updateAdminRow('/admin/categories', id, values);
    case 'products': return updateAdminRow('/admin/products', id, values);
    case 'product_variants': return updateAdminRow('/admin/product_variants', id, values);
    case 'product_prices': return updateAdminRow('/admin/product_prices', id, values);
    case 'warehouses': return updateAdminRow('/admin/warehouses', id, values);
    case 'suppliers': return updateAdminRow('/admin/suppliers', id, values);
    case 'purchase_orders': return updateAdminRow('/admin/purchase_orders', id, values);
    case 'purchase_order_items': return updateAdminRow('/admin/purchase_order_items', id, values);
    default: throw new Error(`Update is not supported for ${table}`);
  }
}

export function deleteInventoryTableRow(table: InventoryTable, id: number) {
  switch (table) {
    case 'categories': return deleteAdminRow('/admin/categories', id);
    case 'products': return deleteAdminRow('/admin/products', id);
    case 'product_variants': return deleteAdminRow('/admin/product_variants', id);
    case 'product_prices': return deleteAdminRow('/admin/product_prices', id);
    case 'warehouses': return deleteAdminRow('/admin/warehouses', id);
    case 'suppliers': return deleteAdminRow('/admin/suppliers', id);
    case 'purchase_orders': return deleteAdminRow('/admin/purchase_orders', id);
    case 'purchase_order_items': return deleteAdminRow('/admin/purchase_order_items', id);
    default: throw new Error(`Delete is not supported for ${table}`);
  }
}
