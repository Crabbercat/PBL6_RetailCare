package com.example.test_db.repository;

import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.example.test_db.entity.Warranty;

public interface WarrantyRepository extends JpaRepository<Warranty, Integer> {
	Optional<Warranty> findFirstByUnitSerialNumberOrderByStartDateDesc(String serialNumber);

	@Query("""
			select warranty from Warranty warranty
			join warranty.unit unit
			left join unit.customer customer
			where (:unitId is null or unit.unitId = :unitId)
			  and (:customerId is null or customer.customerId = :customerId)
			  and (:status is null or lower(warranty.status) = lower(:status))
			""")
	Page<Warranty> search(
			@Param("unitId") Integer unitId,
			@Param("customerId") Integer customerId,
			@Param("status") String status,
			Pageable pageable);

	@Modifying
	@Query("""
			update Warranty warranty
			set warranty.status = 'EXPIRED'
			where warranty.endDate is not null
			  and warranty.endDate <= :now
			  and upper(warranty.status) not in ('EXPIRED', 'VOIDED')
			""")
	int expireEndedWarranties(@Param("now") java.time.LocalDateTime now);
}