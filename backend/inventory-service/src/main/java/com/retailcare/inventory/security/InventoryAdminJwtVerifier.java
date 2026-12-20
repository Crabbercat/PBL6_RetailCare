package com.retailcare.inventory.security;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

@Component
public class InventoryAdminJwtVerifier {
    private final ObjectMapper objectMapper;
    private final byte[] secret;

    public InventoryAdminJwtVerifier(
            ObjectMapper objectMapper,
            @Value("${security.jwt-secret}") String secret) {
        if (secret == null || secret.isBlank() || secret.length() < 32
                || secret.contains("retailcare-local-secret") || secret.contains("change-me")) {
            throw new IllegalArgumentException("security.jwt-secret must be a strong non-local secret of at least 32 characters");
        }
        this.objectMapper = objectMapper;
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }

    public Map<String, Object> verifyAccessToken(String token) {
        try {
            String[] parts = token.split("\\.", -1);
            if (parts.length != 3) {
                return null;
            }
            Map<String, Object> header = objectMapper.readValue(
                    Base64.getUrlDecoder().decode(parts[0]), new TypeReference<>() {});
            if (!"HS256".equals(header.get("alg"))) {
                return null;
            }
            byte[] expectedSignature = sign(parts[0] + "." + parts[1]);
            byte[] actualSignature = Base64.getUrlDecoder().decode(parts[2]);
            if (!MessageDigest.isEqual(expectedSignature, actualSignature)) {
                return null;
            }

            Map<String, Object> claims = objectMapper.readValue(
                    Base64.getUrlDecoder().decode(parts[1]), new TypeReference<>() {});
            Object expiresAt = claims.get("exp");
            if (!"access".equals(claims.get("type"))
                    || !(expiresAt instanceof Number expiration)
                    || expiration.longValue() <= Instant.now().getEpochSecond()) {
                return null;
            }
            return claims;
        } catch (IOException | GeneralSecurityException | IllegalArgumentException exception) {
            return null;
        }
    }

    private byte[] sign(String value) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret, "HmacSHA256"));
        return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
    }
}
