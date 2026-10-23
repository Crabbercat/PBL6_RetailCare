package com.example.test_db.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "customers")
@Getter
@Setter
@NoArgsConstructor
public class Customer {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "customer_id")
	private Integer customerId;

	@Column(name = "user_id")
	private Integer userId;

	@Column(name = "fullname", length = 150)
	private String fullname;

	@Column(length = 20)
	private String phone;

	@Column(columnDefinition = "text")
	private String address;

	@Column(length = 150)
	private String email;
}