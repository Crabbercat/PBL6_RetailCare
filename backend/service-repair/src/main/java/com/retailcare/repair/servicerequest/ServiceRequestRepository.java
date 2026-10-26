package com.retailcare.repair.servicerequest;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface ServiceRequestRepository extends JpaRepository<ServiceRequest, Long> {

    // Items and repair records are fetched in the same query (no N+1).
    @Override
    @EntityGraph(attributePaths = {"items", "items.repairRecord"})
    Optional<ServiceRequest> findById(Long requestId);

    /** All requests, or only those of one customer when customerId is given. */
    @EntityGraph(attributePaths = {"items", "items.repairRecord"})
    @Query("select r from ServiceRequest r where :customerId is null or r.customerId = :customerId order by r.requestId")
    List<ServiceRequest> findAllOwnedBy(Long customerId);
}
