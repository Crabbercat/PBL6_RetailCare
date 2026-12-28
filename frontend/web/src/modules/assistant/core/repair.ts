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
  RECEIVED: 'Received',
  DIAGNOSING: 'Diagnosing',
  WAITING_FOR_CUSTOMER_APPROVAL: 'Awaiting customer approval',
  CANCELLED: 'Cancelled',
  REPAIRING: 'Repairing',
  COMPLETED: 'Repair completed',
  UNREPAIRABLE: 'Cannot be repaired',
  RETURNED: 'Returned',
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

/** The Vietnamese label only, for every role: codes are for code, not for people (docs/chatbot/ADR.md ADR-018). */
export function statusLabel(status: string): string {
  return STATUS_LABELS[status as RepairStatus] ?? status;
}

/** A UTC timestamp as "dd/MM/yyyy HH:mm" in timeZone (ADR-034); null stays null. */
export function formatTime(iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
}
