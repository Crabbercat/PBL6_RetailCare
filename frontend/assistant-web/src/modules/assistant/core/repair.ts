import type { UserRole } from '../contract';

/**
 * roleId -> assistant role (detailed-spec P2). Must match ROLE_BY_ROLE_ID in
 * backend/assistant-gateway/src/auth.ts. Seed roles: 1 ADMIN, 2 MANAGER, 3 STAFF, 4 CUSTOMER.
 */
export const ROLE_BY_ROLE_ID: Readonly<Record<number, UserRole>> = {
  1: 'TECHNICIAN',
  2: 'TECHNICIAN',
  3: 'TECHNICIAN',
  4: 'CUSTOMER',
};

export function roleFromRoleId(roleId: number): UserRole | null {
  return ROLE_BY_ROLE_ID[roleId] ?? null;
}

export type RepairStatus =
  | 'RECEIVED' | 'DIAGNOSING' | 'WAITING_FOR_CUSTOMER_APPROVAL' | 'CANCELLED'
  | 'REPAIRING' | 'COMPLETED' | 'UNREPAIRABLE' | 'RETURNED';

export const STATUS_LABELS: Readonly<Record<RepairStatus, string>> = {
  RECEIVED: 'Đã tiếp nhận',
  DIAGNOSING: 'Đang chẩn đoán',
  WAITING_FOR_CUSTOMER_APPROVAL: 'Chờ khách hàng xác nhận',
  CANCELLED: 'Đã huỷ',
  REPAIRING: 'Đang sửa chữa',
  COMPLETED: 'Đã sửa xong',
  UNREPAIRABLE: 'Không sửa được',
  RETURNED: 'Đã trả máy',
};

/** Valid transitions ([RS] 4.2, openapi-v1.yaml). */
export const TRANSITIONS: Readonly<Record<RepairStatus, readonly RepairStatus[]>> = {
  RECEIVED: ['DIAGNOSING'],
  DIAGNOSING: ['WAITING_FOR_CUSTOMER_APPROVAL', 'UNREPAIRABLE'],
  WAITING_FOR_CUSTOMER_APPROVAL: ['REPAIRING', 'CANCELLED'],
  REPAIRING: ['COMPLETED', 'UNREPAIRABLE'],
  COMPLETED: ['RETURNED'],
  CANCELLED: ['RETURNED'],
  UNREPAIRABLE: ['RETURNED'],
  RETURNED: [],
};

/** Technician sees "label – CODE", customer sees the label only (detailed-spec 10). */
export function statusLabel(status: string, role: UserRole): string {
  const label = STATUS_LABELS[status as RepairStatus];
  if (!label) return status;
  return role === 'TECHNICIAN' ? `${label} – ${status}` : label;
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
}
