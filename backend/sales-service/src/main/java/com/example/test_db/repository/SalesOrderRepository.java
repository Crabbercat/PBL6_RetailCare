package com.example.test_db.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.test_db.entity.SalesOrder;

public interface SalesOrderRepository extends JpaRepository<SalesOrder, Integer> {
	java.util.Optional<SalesOrder> findByIdempotencyKey(String idempotencyKey);

	@Query("""
			select salesOrder from SalesOrder salesOrder
			where (:customerId is null or salesOrder.customer.customerId = :customerId)
			  and (:status is null or upper(salesOrder.status) = :status)
			""")
	Page<SalesOrder> search(
			@Param("customerId") Integer customerId,
			@Param("status") String status,
			Pageable pageable);
}
