package com.example.test_db.repository;

import java.util.List;
import java.util.Collection;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.test_db.entity.Payment;

public interface PaymentRepository extends JpaRepository<Payment, Integer> {
	java.util.Optional<Payment> findByIdempotencyKey(String idempotencyKey);

	List<Payment> findByOrderOrderIdOrderByPaidAtDesc(Integer orderId);

	boolean existsByOrderOrderIdAndStatusIn(Integer orderId, Collection<String> statuses);

	@Query("""
			select payment from Payment payment
			where (:orderId is null or payment.order.orderId = :orderId)
			  and (:status is null or upper(payment.status) = :status)
			""")
	Page<Payment> search(
			@Param("orderId") Integer orderId,
			@Param("status") String status,
			Pageable pageable);
}
