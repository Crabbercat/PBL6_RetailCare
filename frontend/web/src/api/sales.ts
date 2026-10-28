import { salesApiUrl } from './baseUrls';

export type Customer = {
  customerId: number;
  userId: number | null;
  fullname: string;
  phone: string;
  address: string | null;
  email: string | null;
};

export type Order = {
  orderId: number;
  customerId: number;
  createdBy: number | null;
  totalAmount: number;
  status: string;
  createdAt: string;
};

export type OrderItemRequest = { variantId: number; quantity: number; unitPrice: number };
export type ProductUnit = { unitId: number; orderItemId: number; customerId: number | null; serialNumber: string; soldAt: string | null; status: string };
export type Warranty = { warrantyId: number; unitId: number; type: string; startDate: string | null; endDate: string | null; status: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(salesApiUrl(path), {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Sales API failed with status ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function listCustomers() { return request<Customer[]>('/customers?size=100'); }
export function updateCustomer(customerId: number, customer: Omit<Customer, 'customerId' | 'userId'>) {
  return request<Customer>(`/customers/${customerId}`, { method: 'PUT', body: JSON.stringify(customer) });
}
export function listOrders(customerId: number) { return request<Order[]>(`/orders?customerId=${customerId}&size=100`); }
export function createOrder(customerId: number, items: OrderItemRequest[]) {
  return request<Order>('/orders', { method: 'POST', body: JSON.stringify({ customerId, items }) });
}
export function listProductUnits(customerId: number) { return request<ProductUnit[]>(`/product-units?customerId=${customerId}&size=100`); }
export function listWarranties(customerId: number) { return request<Warranty[]>(`/warranties?customerId=${customerId}&size=100`); }
