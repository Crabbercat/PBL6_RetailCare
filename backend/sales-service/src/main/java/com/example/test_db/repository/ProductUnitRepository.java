package com.example.test_db.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.test_db.entity.ProductUnit;

public interface ProductUnitRepository extends JpaRepository<ProductUnit, Integer> {
	List<ProductUnit> findByCustomerCustomerId(Integer customerId);

	Optional<ProductUnit> findBySerialNumber(String serialNumber);

	boolean existsBySerialNumber(String serialNumber);

	long countByOrderItemOrderItemId(Integer orderItemId);

	@Query("""
			select productUnit from ProductUnit productUnit
			left join productUnit.customer customer
			where (:customerId is null or customer.customerId = :customerId)
			  and (:status is null or lower(productUnit.status) = lower(:status))
			""")
	Page<ProductUnit> search(
			@Param("customerId") Integer customerId,
			@Param("status") String status,
			Pageable pageable);
}