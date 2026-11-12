package com.example.test_db.entity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "payments")
@Getter
@Setter
@NoArgsConstructor
public class Payment {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "payment_id")
	private Integer paymentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "order_id", nullable = false)
	private SalesOrder order;

	@Column(precision = 12, scale = 2)
	private BigDecimal amount;

	@Column(length = 50)
	private String method;

	@Column(length = 50)
	private String status;

	@Column(name = "paid_at")
	private LocalDateTime paidAt;

	@Column(length = 50)
	private String provider;

	@Column(name = "provider_transaction_id", length = 100)
	private String providerTransactionId;

	@Column(name = "idempotency_key", length = 100)
	private String idempotencyKey;

	@Column(name = "updated_at")
	private LocalDateTime updatedAt;
}
