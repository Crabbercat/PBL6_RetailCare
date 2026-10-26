package com.retailcare.repair.idempotency;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.io.Serializable;
import java.time.OffsetDateTime;
import java.util.UUID;

/** Stored outcome of a write command (DetailedSpecification 6.4). Rows are written by IdempotencyKeyRepository. */
@Entity
@Table(name = "repair_service_idempotency_keys")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class IdempotencyKey {

    @EmbeddedId
    private Id id;

    @JdbcTypeCode(SqlTypes.CHAR)
    private String requestHash;

    private int statusCode;

    @JdbcTypeCode(SqlTypes.JSON)
    private String responseBody;

    private OffsetDateTime createdAt;

    @Embeddable
    public record Id(UUID idempotencyKey, Long userId) implements Serializable {
    }
}
