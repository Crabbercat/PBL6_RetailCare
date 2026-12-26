# Inventory outbox: monitoring and reconciliation

Sales persists reserve, commit, release and return/refund restock operations in
`inventory_operations` before calling Inventory. Retryable failures use backoff
and lease recovery; rejected operations enter `FAILED` and require investigation.

## Dashboard and alert

- Authenticated staff view: `GET /api/v1/sales/outbox/monitoring`. The JSON
  contains counts by status, cumulative extra attempts (`retryAttempts`), the
  stale threshold, and operations in `FAILED` longer than that threshold.
- The Sales administration page displays these counts, retry attempts, and
  stale failures, refreshing once per minute.
- Micrometer gauges from Sales Actuator `/actuator/metrics`:
  `retailcare.outbox.operations{status=...}`,
  `retailcare.outbox.retry.attempts`, and `retailcare.outbox.failed.stale`.
  Graph status counts and retry attempts over time; alert when stale FAILED > 0.
- Every newly stale operation emits `OUTBOX_FAILED_STALE` at ERROR level once
  per process until it leaves the stale set. Configure
  `OUTBOX_FAILED_ALERT_SECONDS` (default 900) and
  `OUTBOX_MONITOR_INTERVAL_MS` (default 60000). Deduplication is in-memory;
  after restart the alert may repeat. External log/metric alerting is still
  required to notify an operator.

## Reconciliation procedure

1. Record the operation ID, order ID, case ID, type, attempts, last error and
   update time from the dashboard. Inspect `GET /api/v1/sales/orders/{orderId}/inventory-operations`;
   for a return/refund also inspect
   `GET /api/v1/sales/payment-cases/{caseId}/inventory-operations`.
2. Compare Sales with Inventory reservations or transactions by order ID and
   operation/idempotency key. An Inventory 4xx rejection is often a business
   conflict; resolve its cause before replay. For restock, verify the target
   warehouse, variant and quantity, especially after a timeout.
3. If the case is approved and its restock operations are `FAILED`, use
   `POST /api/v1/sales/payment-cases/{caseId}/inventory-operations/retry`.
   The same stable idempotency key is reused. Confirm all operations become
   `SUCCEEDED` and the case gains `restockedAt` only after every variant succeeds.
4. For failed reserve/commit/release, reissue the original Sales order action
   only after verifying its preconditions; the existing operation key is reused.
   Observe status until `SUCCEEDED` or `FAILED` again. If state differs between
   Sales and Inventory, escalate for an application-level compensating action.
5. Never edit `inventory_operations`, stock balances, or `restocked_at` directly
   as an ad-hoc fix: that bypasses idempotency and audit history. Record the
   incident, observed state and final resolution.

Read-only SQL for diagnosis (run against the Sales database):

```sql
SELECT operation_id, order_id, case_id, operation_type, operation_key,
       status, attempts, next_attempt_at, lease_until, last_error, updated_at
FROM inventory_operations
WHERE status IN ('FAILED', 'RETRY', 'PROCESSING')
ORDER BY updated_at;
```

The dashboard's `retryAttempts` is a cumulative total since data retention
began, not a per-minute rate; use a monitoring-system delta for a rate chart.
