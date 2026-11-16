package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.ServiceRequestsApi;
import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.Caller;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.util.List;
import java.util.UUID;

/** Mappings, validation and documentation come from ServiceRequestsApi (generated from openapi-v1.yaml). */
@RestController
@RequiredArgsConstructor
public class ServiceRequestsController implements ServiceRequestsApi {

    private final ServiceRequestService service;

    @Override
    public ResponseEntity<ServiceRequestResult> createServiceRequest(Long userId, Integer roleId, UUID idempotencyKey,
                                                                     CreateServiceRequestCommand command) {
        ServiceRequestResult result = service.create(Caller.of(userId, roleId), idempotencyKey, command);
        // Path only: the internal host means nothing to clients, the Orchestrator exposes it under its own host.
        String location = ServletUriComponentsBuilder.fromCurrentRequestUri()
                .path("/{requestId}").buildAndExpand(result.getRequestId()).getPath();
        return ResponseEntity.created(URI.create(location)).body(result);
    }

    @Override
    public ResponseEntity<List<ServiceRequestResult>> getServiceRequests(Long userId, Integer roleId, Long customerId) {
        return ResponseEntity.ok(service.list(Caller.of(userId, roleId), customerId));
    }

    /** customer_id on the query is deprecated and ignored: ownership comes from the caller. */
    @Override
    public ResponseEntity<ServiceRequestResult> getServiceRequestById(Long userId, Integer roleId, Long requestId,
                                                                      Long customerId) {
        return ResponseEntity.ok(service.get(Caller.of(userId, roleId), requestId));
    }
}
