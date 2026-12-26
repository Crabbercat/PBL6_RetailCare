package com.retailcare.identity.auth;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.HexFormat;
import java.util.UUID;

@Service
public class JwtTokenService {
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DECODER = Base64.getUrlDecoder();
    private final ObjectMapper mapper;
    private final byte[] secret;
    private final long accessSeconds;
    private final long refreshSeconds;

    public JwtTokenService(ObjectMapper mapper,
                           @Value("${security.jwt-secret}") String secret,
                           @Value("${security.access-token-minutes:15}") long accessMinutes,
                           @Value("${security.refresh-token-days:7}") long refreshDays) {
        if (secret == null || secret.isBlank() || secret.length() < 32
                || secret.contains("retailcare-local-secret") || secret.contains("change-me")) {
            throw new IllegalArgumentException("security.jwt-secret must be a strong non-local secret of at least 32 characters");
        }
        this.mapper = mapper;
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.accessSeconds = accessMinutes * 60;
        this.refreshSeconds = refreshDays * 24 * 60 * 60;
    }

    public IssuedToken accessToken(int userId, int roleId) { return issue(userId, roleId, "access", accessSeconds); }
    public IssuedToken refreshToken(int userId, int roleId) { return issue(userId, roleId, "refresh", refreshSeconds); }

    public Map<String, Object> verify(String token, String expectedType) {
        try {
            String[] pieces = token.split("\\.", -1);
            if (pieces.length != 3 || !MessageDigest.isEqual(sign(pieces[0] + "." + pieces[1]), B64_DECODER.decode(pieces[2]))) return null;
            Map<String, Object> claims = mapper.readValue(B64_DECODER.decode(pieces[1]), new TypeReference<>() { });
            if (!expectedType.equals(claims.get("type")) || ((Number) claims.get("exp")).longValue() <= Instant.now().getEpochSecond()) return null;
            return claims;
        } catch (Exception ignored) {
            return null;
        }
    }

    public static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    public long accessSeconds() { return accessSeconds; }

    private IssuedToken issue(int userId, int roleId, String type, long lifetime) {
        long now = Instant.now().getEpochSecond();
        String jti = UUID.randomUUID().toString();
        Map<String, Object> header = Map.of("alg", "HS256", "typ", "JWT");
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("sub", Integer.toString(userId)); claims.put("role_id", roleId); claims.put("type", type);
        claims.put("jti", jti); claims.put("iat", now); claims.put("exp", now + lifetime);
        try {
            String encodedHeader = B64.encodeToString(mapper.writeValueAsBytes(header));
            String encodedClaims = B64.encodeToString(mapper.writeValueAsBytes(claims));
            String value = encodedHeader + "." + encodedClaims + "." + B64.encodeToString(sign(encodedHeader + "." + encodedClaims));
            return new IssuedToken(value, jti, now + lifetime);
        } catch (Exception e) { throw new IllegalStateException("Cannot create token", e); }
    }

    private byte[] sign(String value) {
        try { Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(secret, "HmacSHA256")); return mac.doFinal(value.getBytes(StandardCharsets.UTF_8)); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    public record IssuedToken(String value, String jti, long expiresAt) { }
}
