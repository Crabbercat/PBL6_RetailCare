# Repair Service API

Base path: `/api/repair-service/v1`

Mọi endpoint cần header danh tính `X-RetailCare-User-Id`, `X-RetailCare-Role-Id` do API Gateway chèn sau khi xác minh token (P1). Thiếu hoặc sai -> 401;
vai trò hoặc quyền sở hữu không đạt -> 403. Technician = role 1, 2, 3; Customer = role 4.
`customer_id` là mã khách hàng của Sales: Customer chỉ truy cập được yêu cầu có `customer_id` gắn với tài khoản của mình
(Repair hỏi Sales `GET /api/customers/{id}`). `created_by` / `updated_by` / `customer_id` trong body bị bỏ qua.

| Method | Path | Header | Query | Body | Success | Errors |
|---|---|---|---|---|---|---|
| POST | `/service-requests` (Technician) | `Idempotency-Key` | | `CreateServiceRequestCommand` | 201 `ServiceRequestResult` | 401, 403, 422, 500 |
| GET | `/service-requests` | | `customer_id` (Technician: lọc; Customer: bắt buộc, của chính mình) | | 200 `ServiceRequestResult[]` | 401, 403, 422, 500 |
| GET | `/service-requests/{request_id}` | | | | 200 `ServiceRequestResult` | 401, 403, 404, 422, 500 |
| PATCH | `/repair-records/{repair_id}/status` (Technician) | `Idempotency-Key` | | `UpdateRepairStatusCommand` | 200 `RepairRecordResult` | 401, 403, 404, 409, 422, 500 |
| PUT | `/repair-records/{repair_id}/diagnosis` (Technician) | `Idempotency-Key` | | `RecordDiagnosisCommand` | 200 `RepairRecordResult` | 401, 403, 404, 409, 422, 500 |
| PUT | `/repair-records/{repair_id}/completion` (Technician) | `Idempotency-Key` | | `CompleteRepairCommand` | 200 `RepairRecordResult` | 401, 403, 404, 409, 422, 500 |
| POST | `/repair-records/{repair_id}/decision` (Customer) | `Idempotency-Key` | | `CustomerDecisionCommand` | 200 `RepairRecordResult` | 401, 403, 404, 409, 422, 500 |
| GET | `/repair-records/{repair_id}` | | | | 200 `RepairRecordDetailResult` | 401, 403, 404, 422, 500 |
| GET | `/repair-records/{repair_id}/history` | | | | 200 `RepairHistoryResult[]` | 401, 403, 404, 422, 500 |
