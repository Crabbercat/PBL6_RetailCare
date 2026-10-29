package com.retailcare.repair.idempotency;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.OffsetDateTime;
import java.util.UUID;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKey, IdempotencyKey.Id> {

    /**
     * Reserves the key with a placeholder outcome. Returns 0 when the key already exists; if another transaction
     * holds the same key, PostgreSQL makes this statement wait until that transaction commits or rolls back.
     */
    @Modifying
    @Query(nativeQuery = true, value = """
            INSERT INTO repair_service_idempotency_keys (idempotency_key, user_id, request_hash, status_code, response_body)
            VALUES (:key, :userId, :requestHash, 0, '{}')
            ON CONFLICT DO NOTHING""")
    int claim(UUID key, Long userId, String requestHash);

    @Modifying
    @Query(nativeQuery = true, value = """
            UPDATE repair_service_idempotency_keys
            SET status_code = :statusCode, response_body = CAST(:responseBody AS jsonb)
            WHERE idempotency_key = :key AND user_id = :userId""")
    void complete(UUID key, Long userId, int statusCode, String responseBody);

    @Modifying
    @Query("delete from IdempotencyKey k where k.createdAt < :cutoff")
    int deleteCreatedBefore(OffsetDateTime cutoff);
}
