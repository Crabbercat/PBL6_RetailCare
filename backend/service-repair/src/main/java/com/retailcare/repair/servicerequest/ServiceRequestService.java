package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.common.Caller;
import com.retailcare.repair.common.CustomerAccounts;
import com.retailcare.repair.idempotency.IdempotencyService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ServiceRequestService {

    private final ServiceRequestRepository repository;
    private final ServiceRequestMapper mapper;
    private final IdempotencyService idempotency;
    private final CustomerAccounts customers;
    private final SalesDeviceClient devices;

    /** UC-01 (DetailedSpecification 5.6), Technician only: one repair record in status RECEIVED per item. */
    @Transactional
    public ServiceRequestResult create(Caller caller, UUID idempotencyKey, CreateServiceRequestCommand command) {
        caller.requireTechnician();
        command.getItems().forEach(item -> {
            if (item.getUnitId() == null
                    && (item.getSerialNumber() == null || item.getSerialNumber().isBlank())) {
                throw ApiException.validation(
                        "Either unit_id or serial_number is required", "unit_id", "serial_number");
            }
        });
        return idempotency.execute(idempotencyKey, caller.userId(), command,
                HttpStatus.CREATED, ServiceRequestResult.class, () -> {
                    ServiceRequest request = new ServiceRequest(command.getCustomerId(), caller.userId(), command.getDescription());
                    command.getItems().forEach(item -> {
                        SalesDeviceClient.VerifiedDevice device = devices.verify(
                                item.getUnitId(),
                                item.getSerialNumber(),
                                command.getCustomerId(),
                                item.getVariantId());
                        if (device == null) {
                            throw new IllegalStateException("Sales device verification returned no result");
                        }
                        request.addItem(item.getVariantId(), device.unitId(), device.serialNumber(),
                                device.warrantyStatus(), device.warrantyCovered(), item.getCondition());
                    });
                    return mapper.toResult(repository.save(request));
                });
    }

    /**
     * UC-02. A Technician gets all requests, or those of customerId. A Customer must pass their own customer_id,
     * checked against Sales.
     */
    public List<ServiceRequestResult> list(Caller caller, Long customerId) {
        if (caller.isCustomer()) {
            if (customerId == null) {
                throw ApiException.validation("customer_id là bắt buộc khi người gọi là Customer", "customer_id");
            }
            caller.requireOwnerOf(customerId, customers, "Không có quyền truy cập yêu cầu của khách hàng này");
        }
        return mapper.toResults(repository.findAllOwnedBy(customerId));
    }

    /** UC-02. A Customer must own the request. */
    public ServiceRequestResult get(Caller caller, Long requestId) {
        ServiceRequest request = repository.findById(requestId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy yêu cầu sửa chữa"));
        caller.requireOwnerOf(request.getCustomerId(), customers, "Không có quyền truy cập yêu cầu này");
        return mapper.toResult(request);
    }
}
