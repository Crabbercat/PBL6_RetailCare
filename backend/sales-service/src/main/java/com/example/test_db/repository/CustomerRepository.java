package com.example.test_db.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import com.example.test_db.entity.Customer;

public interface CustomerRepository extends JpaRepository<Customer, Integer> {
	Page<Customer> findByUserId(Integer userId, Pageable pageable);

	Page<Customer> findByFullnameContainingIgnoreCaseOrPhoneContainingIgnoreCaseOrEmailContainingIgnoreCase(
			String fullname, String phone, String email, Pageable pageable);
}
