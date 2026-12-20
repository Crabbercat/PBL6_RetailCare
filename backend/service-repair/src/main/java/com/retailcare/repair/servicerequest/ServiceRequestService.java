package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.ApiException;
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
    private final SalesDeviceClient devices;

    /** UC-01 (DetailedSpecification 5.6): one repair record in status RECEIVED per item. */
    @Transactional
    public ServiceRequestResult create(UUID idempotencyKey, CreateServiceRequestCommand command) {
        command.getItems().forEach(item -> {
            if (item.getUnitId() == null
                    && (item.getSerialNumber() == null || item.getSerialNumber().isBlank())) {
                throw ApiException.validation(
                        "Either unit_id or serial_number is required", "unit_id", "serial_number");
            }
        });
        devices.requireCustomerOwnership(command.getCustomerId());
        return idempotency.execute(idempotencyKey, command.getCreatedBy(), command,
                HttpStatus.CREATED, ServiceRequestResult.class, () -> {
                    ServiceRequest request = new ServiceRequest(command.getCustomerId(), command.getCreatedBy(), command.getDescription());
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

    /** UC-02. customerId restricts the list to the requests of that customer. */
    public List<ServiceRequestResult> list(Long customerId) {
        if (customerId != null) devices.requireCustomerOwnership(customerId);
        return mapper.toResults(repository.findAllOwnedBy(customerId));
    }

    /** UC-02. When customerId is given (caller is a Customer), it must own the request. */
    public ServiceRequestResult get(Long requestId, Long customerId) {
        if (customerId != null) devices.requireCustomerOwnership(customerId);
        ServiceRequest request = repository.findById(requestId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy yêu cầu sửa chữa"));
        if (customerId != null && !customerId.equals(request.getCustomerId())) {
            throw ApiException.forbidden("Không có quyền truy cập yêu cầu này");
        }
        return mapper.toResult(request);
    }
}
