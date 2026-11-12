package com.example.test_db.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;

import com.example.test_db.entity.OrderItem;

public interface OrderItemRepository extends JpaRepository<OrderItem, Integer> {
    java.util.List<OrderItem> findByOrderOrderId(Integer orderId);

	@Query("""
			select orderItem from OrderItem orderItem
			join fetch orderItem.order salesOrder
			where orderItem.orderItemId = :orderItemId
			""")
	java.util.Optional<OrderItem> findDetailedById(@Param("orderItemId") Integer orderItemId);
}
