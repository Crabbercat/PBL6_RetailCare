import { repairApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

export type RepairStatus = 'RECEIVED' | 'DIAGNOSING' | 'WAITING_FOR_CUSTOMER_APPROVAL' | 'CANCELLED' | 'REPAIRING' | 'COMPLETED' | 'UNREPAIRABLE' | 'RETURNED';
export type RepairItem = { itemId: number; unitId?: number | null; variantId: number; condition: string; repairId: number; status: RepairStatus; handedOverAt?: string | null };
export type ServiceRequest = { requestId: number; customerId: number; createdBy: number; description: string; createdAt: string; items: RepairItem[] };
export type RepairRecord = { repairId: number; itemId: number; technicianId: number | null; status: RepairStatus; diagnosis: string | null; type: 'WARRANTY' | 'REPAIR' | null; cost: number | null; repairResult: string | null; completedAt: string | null; handedOverAt?: string | null };
export type RepairHistory = { historyId: number; repairId: number; updatedBy: number; status: RepairStatus; note: string | null; createdAt: string };
export type RepairPayment = { paymentId: number; repairId: number; customerId: number; amount: number; provider: string; providerTransactionId: string; status: 'SUCCESS' | 'FAILED' | 'REFUNDED'; createdAt: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(repairApiUrl(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    body: typeof init?.body === 'string' && !path.includes('/payments')
      ? JSON.stringify(mapKeys(JSON.parse(init.body), key => key.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`)))
      : init?.body,
  });
  if (!response.ok) throw new Error((await response.text()) || `Repair API failed with status ${response.status}`);
  if (response.status === 204) return undefined as T;
  return mapKeys(await response.json(), key => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())) as T;
}

function mapKeys(value: unknown, rename: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map(item => mapKeys(item, rename));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [rename(key), mapKeys(item, rename)]));
  }
  return value;
}

const key = () => crypto.randomUUID();
export function createServiceRequest(command: { createdBy: number; customerId: number; description: string; items: { unitId?: number; variantId: number; condition: string }[] }, idempotencyKey: string = key()) {
  return request<ServiceRequest>('/service-requests', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(command) });
}
export function listServiceRequests(customerId?: number) { return request<ServiceRequest[]>(`/service-requests${customerId ? `?customer_id=${customerId}` : ''}`); }
export function getServiceRequest(requestId: number, customerId?: number) { return request<ServiceRequest>(`/service-requests/${requestId}${customerId ? `?customer_id=${customerId}` : ''}`); }
export function getRepairRecord(repairId: number, customerId?: number) { return request<RepairRecord>(`/repair-records/${repairId}${customerId ? `?customer_id=${customerId}` : ''}`); }
export function getRepairHistory(repairId: number) { return request<RepairHistory[]>(`/repair-records/${repairId}/history`); }
export function updateRepairStatus(repairId: number, updatedBy: number, status: RepairStatus, note?: string) { return request<RepairRecord>(`/repair-records/${repairId}/status`, { method: 'PATCH', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ repairId, updatedBy, status, note }) }); }
export function recordDiagnosis(repairId: number, updatedBy: number, diagnosis: string, type: 'WARRANTY' | 'REPAIR', cost: number) { return request<RepairRecord>(`/repair-records/${repairId}/diagnosis`, { method: 'PUT', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ repairId, updatedBy, diagnosis, type, cost }) }); }
export function submitCustomerDecision(repairId: number, customerId: number, decision: 'APPROVE' | 'REJECT', note?: string) { return request<RepairRecord>(`/repair-records/${repairId}/decision`, { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ repairId, customerId, decision, note }) }); }
export function completeRepair(repairId: number, updatedBy: number, repairResult: string) { return request<RepairRecord>(`/repair-records/${repairId}/completion`, { method: 'PUT', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ repairId, updatedBy, repairResult }) }); }
export function listRepairPayments(repairId: number, customerId?: number) { return request<RepairPayment[]>(`/repair-records/${repairId}/payments${customerId ? `?customerId=${customerId}` : ''}`); }
export function payRepair(repairId: number, customerId: number, amount: number) { return request<RepairPayment>(`/repair-records/${repairId}/payments`, { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ customerId, amount }) }); }
