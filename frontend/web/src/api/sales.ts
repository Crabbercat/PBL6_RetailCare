import { readApi } from './errorMessages';
import { salesApiUrl, salesV1ApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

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
export type OrderItem = { orderItemId: number; orderId: number; variantId: number; quantity: number; unitPrice: number; subtotal: number };
export type OrderStatusHistory = {
  historyId: number;
  orderId: number;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: string;
};
export type Payment = { paymentId: number; orderId: number; amount: number; method: string; status: string; paidAt: string | null };
export type PaymentCase = { caseId: number; orderId: number; paymentId: number | null; type: 'RETURN' | 'REFUND' | 'DISPUTE'; status: string; amount: number; reason: string; createdAt: string; approvedAt: string | null; decisionReason: string | null; restockedAt: string | null };
export type ProductUnit = { unitId: number; orderItemId: number; variantId: number | null; customerId: number | null; serialNumber: string; soldAt: string | null; status: string };
export type Warranty = { warrantyId: number; unitId: number; type: string; startDate: string | null; endDate: string | null; status: string };

async function request<T>(path: string, init?: RequestInit, url = salesApiUrl): Promise<T> {
  const response = await authFetch(url(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  return readApi<T>(response, path);
}

export type CheckoutResult = {
  orderId: number;
  orderStatus: string;
  checkoutStatus: string;
  paymentId: number | null;
  paymentStatus: string | null;
  totalAmount: number;
};

export function startCheckout(items: Pick<OrderItemRequest, 'variantId' | 'quantity'>[], paymentMethod: string, key: string, coupon?:string, expectedTotal?:number) {
  return request<CheckoutResult>('/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: JSON.stringify({ items, paymentMethod, coupon, expectedTotal }),
  }, salesV1ApiUrl);
}

export function getCheckout(orderId: number) {
  return request<CheckoutResult>(`/checkout/${orderId}`, undefined, salesV1ApiUrl);
}

export function cancelCheckout(orderId: number) {
  return request<CheckoutResult>(`/orders/${orderId}/cancel`, { method: 'POST' }, salesV1ApiUrl);
}

export function listCustomers() { return request<Customer[]>('/customers?size=100'); }
export function createCustomer(customer: Omit<Customer, 'customerId' | 'userId'>) {
  return request<Customer>('/customers', { method: 'POST', body: JSON.stringify(customer) });
}
export function updateCustomer(customerId: number, customer: Omit<Customer, 'customerId' | 'userId'>) {
  return request<Customer>(`/customers/${customerId}`, { method: 'PUT', body: JSON.stringify(customer) });
}
async function customerPages<T>(path: string) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await request<T[]>(path + (path.includes('?') ? '&' : '?') + 'size=100&page=' + page);
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

export function listOrders(customerId: number) { return customerPages<Order>(`/orders?customerId=${customerId}`); }
export function createOrder(customerId: number, items: OrderItemRequest[], idempotencyKey?: string) {
  return request<Order>('/orders', { method: 'POST', body: JSON.stringify({ customerId, items, idempotencyKey }) });
}
export function listStaffCustomers() { return customerPages<Customer>('/customers'); }
export function listStaffOrders() { return customerPages<Order>('/orders'); }
export function listStaffPayments() { return customerPages<Payment>('/payments'); }
export function updateOrderStatus(orderId: number, status: 'CONFIRMED' | 'CANCELLED' | 'PROCESSING' | 'COMPLETED', reason?:string) {
  return request<Order>(`/orders/${orderId}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason }) });
}
export function getOrder(orderId: number) { return request<Order>(`/orders/${orderId}`); }
export function getOrderItems(orderId: number) { return request<OrderItem[]>(`/orders/${orderId}/items`); }
export function getOrderStatusHistory(orderId: number) { return request<OrderStatusHistory[]>(`/orders/${orderId}/status-history`); }
export function listOrderPayments(orderId: number) { return request<Payment[]>(`/orders/${orderId}/payments`); }
export function listPaymentCases(orderId: number, paymentId?: number) {
  return request<PaymentCase[]>(`/payment-cases/order/${orderId}${paymentId ? `?paymentId=${paymentId}` : ''}`);
}
export function createPaymentCase(paymentId: number, type: PaymentCase['type'], amount: number, reason: string, orderItemId?: number, quantity?: number) {
  return request<PaymentCase>('/payment-cases', { method: 'POST', body: JSON.stringify({ paymentId, type, amount, reason, orderItemId, quantity }) });
}
export function createPayment(orderId: number, amount: number, method: string, idempotencyKey?: string) {
  return request<Payment>('/payments', { method: 'POST', body: JSON.stringify({ orderId, amount, method, status: 'PENDING', idempotencyKey: idempotencyKey ?? crypto.randomUUID() }) });
}
export function updatePaymentStatus(paymentId: number, status: 'SUCCESS' | 'FAILED' | 'CANCELLED', reason?:string) {
  return request<Payment>(`/payments/${paymentId}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason, refundConfirmed: false }) });
}
export function listProductUnits(customerId: number) { return customerPages<ProductUnit>(`/product-units?customerId=${customerId}`); }
export function listWarranties(customerId: number) { return customerPages<Warranty>(`/warranties?customerId=${customerId}`); }
export function getWarrantyBySerial(serialNumber: string) { return request<Warranty>(`/product-units/${encodeURIComponent(serialNumber)}/warranty`); }
