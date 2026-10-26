package com.retailcare.repair.idempotency;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.repair.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Idempotency-Key handling of DetailedSpecification 6.4. The key row is written in the caller's transaction, so a
 * failed command (any exception) rolls it back and the client can retry with the same key.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IdempotencyService {

    private static final Duration RETENTION = Duration.ofHours(24);

    private final IdempotencyKeyRepository repository;
    private final ObjectMapper objectMapper;

    /**
     * Runs {@code action} once per (key, userId). A repeat with the same method, path and body returns the stored
     * result without running it again; a repeat with different content fails with IDEMPOTENCY_KEY_MISMATCH.
     */
    @SneakyThrows
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T execute(UUID key, Long userId, Object command, HttpStatus status, Class<T> resultType, Supplier<T> action) {
        String requestHash = hash(command);
        if (repository.claim(key, userId, requestHash) == 0) {
            IdempotencyKey stored = repository.findById(new IdempotencyKey.Id(key, userId)).orElseThrow();
            if (!stored.getRequestHash().equals(requestHash)) {
                throw ApiException.idempotencyKeyMismatch();
            }
            return objectMapper.readValue(stored.getResponseBody(), resultType);
        }
        T result = action.get();
        repository.complete(key, userId, status.value(), objectMapper.writeValueAsString(result));
        return result;
    }

    @Scheduled(cron = "0 0 * * * *")
    @Transactional
    public void deleteExpired() {
        int deleted = repository.deleteCreatedBefore(OffsetDateTime.now().minus(RETENTION));
        log.info("Deleted {} idempotency keys older than {}", deleted, RETENTION);
    }

    /** SHA-256 (hex) of the method, path and body of the current request. */
    @SneakyThrows
    private String hash(Object command) {
        HttpServletRequest request = ((ServletRequestAttributes) RequestContextHolder.currentRequestAttributes()).getRequest();
        String content = request.getMethod() + " " + request.getRequestURI() + "\n" + objectMapper.writeValueAsString(command);
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)));
    }
}
