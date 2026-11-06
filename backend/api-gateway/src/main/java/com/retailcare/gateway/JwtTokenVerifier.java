package com.retailcare.gateway;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

@Component
public class JwtTokenVerifier {
    private final ObjectMapper mapper;
    private final byte[] secret;
    public JwtTokenVerifier(ObjectMapper mapper, @Value("${security.jwt-secret:retailcare-local-secret-change-me}") String secret) {
        this.mapper = mapper; this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }
    public Map<String, Object> verifyAccess(String token) {
        try {
            String[] pieces = token.split("\\.", -1);
            if (pieces.length != 3 || !MessageDigest.isEqual(sign(pieces[0] + "." + pieces[1]), Base64.getUrlDecoder().decode(pieces[2]))) return null;
            Map<String, Object> claims = mapper.readValue(Base64.getUrlDecoder().decode(pieces[1]), new TypeReference<>() { });
            if (!"access".equals(claims.get("type")) || ((Number) claims.get("exp")).longValue() <= Instant.now().getEpochSecond()) return null;
            return claims;
        } catch (Exception ignored) { return null; }
    }
    private byte[] sign(String value) {
        try { Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(secret, "HmacSHA256")); return mac.doFinal(value.getBytes(StandardCharsets.UTF_8)); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
}
