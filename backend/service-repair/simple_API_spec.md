# Repair Service API

Base path: `/api/repair-service/v1`

| Method | Path | Header | Query | Body | Success | Errors |
|---|---|---|---|---|---|---|
| POST | `/service-requests` | `Idempotency-Key` | | `CreateServiceRequestCommand` | 201 `ServiceRequestResult` | 422, 500 |
| GET | `/service-requests` | | `customer_id` | | 200 `ServiceRequestResult[]` | 422, 500 |
| GET | `/service-requests/{request_id}` | | `customer_id` | | 200 `ServiceRequestResult` | 403, 404, 422, 500 |
| PATCH | `/repair-records/{repair_id}/status` | `Idempotency-Key` | | `UpdateRepairStatusCommand` | 200 `RepairRecordResult` | 403, 404, 409, 422, 500 |
| PUT | `/repair-records/{repair_id}/diagnosis` | `Idempotency-Key` | | `RecordDiagnosisCommand` | 200 `RepairRecordResult` | 403, 404, 409, 422, 500 |
| PUT | `/repair-records/{repair_id}/completion` | `Idempotency-Key` | | `CompleteRepairCommand` | 200 `RepairRecordResult` | 403, 404, 409, 422, 500 |
| POST | `/repair-records/{repair_id}/decision` | `Idempotency-Key` | | `CustomerDecisionCommand` | 200 `RepairRecordResult` | 403, 404, 409, 422, 500 |
| GET | `/repair-records/{repair_id}` | | `customer_id` | | 200 `RepairRecordDetailResult` | 403, 404, 422, 500 |
| GET | `/repair-records/{repair_id}/history` | | | | 200 `RepairHistoryResult[]` | 404, 422, 500 |
