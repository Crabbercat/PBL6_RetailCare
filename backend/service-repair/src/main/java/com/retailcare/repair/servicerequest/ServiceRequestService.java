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

    /** UC-01 (DetailedSpecification 5.6): one repair record in status RECEIVED per item. */
    @Transactional
    public ServiceRequestResult create(UUID idempotencyKey, CreateServiceRequestCommand command) {
        return idempotency.execute(idempotencyKey, command.getCreatedBy(), command,
                HttpStatus.CREATED, ServiceRequestResult.class, () -> {
                    ServiceRequest request = new ServiceRequest(command.getCustomerId(), command.getCreatedBy(), command.getDescription());
                    command.getItems().forEach(item -> request.addItem(item.getVariantId(), item.getCondition()));
                    return mapper.toResult(repository.save(request));
                });
    }

    /** UC-02. customerId restricts the list to the requests of that customer. */
    public List<ServiceRequestResult> list(Long customerId) {
        return mapper.toResults(repository.findAllOwnedBy(customerId));
    }

    /** UC-02. When customerId is given (caller is a Customer), it must own the request. */
    public ServiceRequestResult get(Long requestId, Long customerId) {
        ServiceRequest request = repository.findById(requestId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy yêu cầu sửa chữa"));
        if (customerId != null && !customerId.equals(request.getCustomerId())) {
            throw ApiException.forbidden("Không có quyền truy cập yêu cầu này");
        }
        return mapper.toResult(request);
    }
}
