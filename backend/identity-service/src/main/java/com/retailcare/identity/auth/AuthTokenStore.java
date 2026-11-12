package com.retailcare.identity.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Optional;

@Repository
public class AuthTokenStore {
    private final JdbcTemplate jdbc;

    public AuthTokenStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @jakarta.annotation.PostConstruct
    void ensureTables() {
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
                    token_id BIGSERIAL PRIMARY KEY,
                    jti VARCHAR(80) NOT NULL UNIQUE,
                    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                    token_hash VARCHAR(64) NOT NULL UNIQUE,
                    expires_at TIMESTAMP NOT NULL,
                    revoked_at TIMESTAMP,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS auth_action_tokens (
                    token_id BIGSERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                    purpose VARCHAR(40) NOT NULL,
                    token_hash VARCHAR(64) NOT NULL UNIQUE,
                    expires_at TIMESTAMP NOT NULL,
                    consumed_at TIMESTAMP,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
    }

    public void saveRefresh(String jti, int userId, String tokenHash, LocalDateTime expiresAt) {
        jdbc.update("INSERT INTO auth_refresh_tokens(jti,user_id,token_hash,expires_at) VALUES (?,?,?,?)",
                jti, userId, tokenHash, Timestamp.valueOf(expiresAt));
    }

    public Optional<RefreshToken> findRefresh(String tokenHash) {
        return jdbc.query("SELECT jti,user_id,expires_at,revoked_at FROM auth_refresh_tokens WHERE token_hash = ?",
                rs -> rs.next() ? Optional.of(new RefreshToken(rs.getString("jti"), rs.getInt("user_id"),
                        rs.getTimestamp("expires_at").toLocalDateTime(),
                        rs.getTimestamp("revoked_at") == null ? null : rs.getTimestamp("revoked_at").toLocalDateTime())) : Optional.empty(),
                tokenHash);
    }

    /** Atomically consumes an active refresh token so concurrent requests cannot both rotate it. */
    public Optional<RefreshToken> consumeRefresh(String tokenHash) {
        return jdbc.query("""
                UPDATE auth_refresh_tokens
                   SET revoked_at = CURRENT_TIMESTAMP
                 WHERE token_hash = ?
                   AND revoked_at IS NULL
                   AND expires_at > CURRENT_TIMESTAMP
                RETURNING jti, user_id, expires_at
                """, rs -> rs.next()
                ? Optional.of(new RefreshToken(rs.getString("jti"), rs.getInt("user_id"),
                        rs.getTimestamp("expires_at").toLocalDateTime(), null))
                : Optional.empty(), tokenHash);
    }

    public void revokeRefresh(String tokenHash) {
        jdbc.update("UPDATE auth_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ? AND revoked_at IS NULL", tokenHash);
    }

    public void revokeAll(int userId) {
        jdbc.update("UPDATE auth_refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL", userId);
    }

    public void saveAction(int userId, String purpose, String tokenHash, LocalDateTime expiresAt) {
        jdbc.update("INSERT INTO auth_action_tokens(user_id,purpose,token_hash,expires_at) VALUES (?,?,?,?)",
                userId, purpose, tokenHash, Timestamp.valueOf(expiresAt));
    }

    public Optional<Integer> consumeAction(String purpose, String tokenHash) {
        return jdbc.query("""
                UPDATE auth_action_tokens
                   SET consumed_at = CURRENT_TIMESTAMP
                 WHERE purpose = ?
                   AND token_hash = ?
                   AND consumed_at IS NULL
                   AND expires_at > CURRENT_TIMESTAMP
                RETURNING user_id
                """, rs -> rs.next() ? Optional.of(rs.getInt("user_id")) : Optional.empty(), purpose, tokenHash);
    }

    public record RefreshToken(String jti, int userId, LocalDateTime expiresAt, LocalDateTime revokedAt) { }
}
