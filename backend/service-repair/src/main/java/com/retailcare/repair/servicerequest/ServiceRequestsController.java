package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.ServiceRequestsApi;
import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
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
    public ResponseEntity<ServiceRequestResult> createServiceRequest(UUID idempotencyKey, CreateServiceRequestCommand command) {
        ServiceRequestResult result = service.create(idempotencyKey, command);
        // Path only: the internal host means nothing to clients, the Orchestrator exposes it under its own host.
        String location = ServletUriComponentsBuilder.fromCurrentRequestUri()
                .path("/{requestId}").buildAndExpand(result.getRequestId()).getPath();
        return ResponseEntity.created(URI.create(location)).body(result);
    }

    @Override
    public ResponseEntity<List<ServiceRequestResult>> getServiceRequests(Long customerId) {
        return ResponseEntity.ok(service.list(customerId));
    }

    @Override
    public ResponseEntity<ServiceRequestResult> getServiceRequestById(Long requestId, Long customerId) {
        return ResponseEntity.ok(service.get(requestId, customerId));
    }
}
