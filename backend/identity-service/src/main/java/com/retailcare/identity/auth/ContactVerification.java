package com.retailcare.identity.auth;

import jakarta.annotation.PostConstruct;
import java.security.SecureRandom;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/auth")
public class ContactVerification {
    private final JdbcTemplate db;
    private final JwtTokenService jwt;
    private final SecureRandom random = new SecureRandom();
    private final RestClient relay;
    private final boolean sandbox;
    private final String emailFrom;
    private final String smsFrom;

    public ContactVerification(JdbcTemplate db, JwtTokenService jwt,
            @Value("${BREVO_EMAIL_FROM:}") String emailFrom,
            @Value("${BREVO_SMS_FROM:RetailCare}") String smsFrom,
            @Value("${BREVO_API_KEY:}") String secret,
            @Value("${security.expose-dev-tokens:false}") boolean dev) {
        this.db = db;
        this.jwt = jwt;
        this.emailFrom = emailFrom;
        this.smsFrom = smsFrom;
        sandbox = dev && secret.isBlank();
        var factory = new org.springframework.http.client.SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        relay = secret.isBlank() ? null : RestClient.builder()
                .requestFactory(factory).baseUrl("https://api.brevo.com/v3")
                .defaultHeader("api-key", secret).build();
    }

    @PostConstruct
    void initialize() {
        db.execute("""
            CREATE TABLE IF NOT EXISTS verified_contacts (
                user_id INT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
                verified_email VARCHAR(255), verified_phone VARCHAR(16),
                pending_phone VARCHAR(16), code_hash VARCHAR(64), attempts INT DEFAULT 0,
                sent_at TIMESTAMP WITH TIME ZONE, expires_at TIMESTAMP WITH TIME ZONE)
            """);
    }

    Map<String,Object> deliver(String channel, String recipient, String purpose, String code) {
        if (sandbox) return Map.of("message", "Sandbox only", "devToken", code);
        boolean sms = channel.equals("sms");
        if (relay == null || (sms ? smsFrom : emailFrom).isBlank())
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        if (recipient != null) {
            try {
                boolean reset = purpose.equals("PASSWORD_RESET");
                String subject = reset ? "RetailCare password reset" : "RetailCare email verification";
                var payload = sms
                        ? Map.of("sender", smsFrom, "recipient", recipient.substring(1),
                            "content", "RetailCare OTP: " + code + ". Valid for 5 minutes. Do not share.")
                        : Map.of("sender", Map.of("email", emailFrom), "to", java.util.List.of(Map.of("email", recipient)),
                            "subject", subject, "textContent", subject + " code: " + code
                            + ". Valid for " + (reset ? "30 minutes" : "24 hours") + ". Do not share this code.");
                relay.post().uri(sms ? "/transactionalSMS/send" : "/smtp/email")
                        .body(payload).retrieve().toBodilessEntity();
            } catch (RuntimeException failure) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Delivery unavailable");
            }
        }
        return Map.of("message", "Request accepted");
    }

    void confirmEmail(int id) {
        db.update("""
            INSERT INTO verified_contacts(user_id, verified_email)
            SELECT user_id, email FROM users WHERE user_id=?
            ON CONFLICT(user_id) DO UPDATE SET verified_email=EXCLUDED.verified_email
            """, id);
    }

    private int actor(String authorization) {
        var claims = authorization.startsWith("Bearer ") ? jwt.verify(authorization.substring(7).trim(), "access") : null;
        if (claims == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return Integer.parseInt(claims.get("sub").toString());
    }

    @GetMapping("/contacts")
    public Map<String,Object> contacts(@RequestHeader("Authorization") String auth) {
        return db.queryForMap("""
            SELECT COALESCE(c.verified_email=u.email,false) AS "emailVerified",
                   c.verified_phone AS "verifiedPhone"
            FROM users u LEFT JOIN verified_contacts c USING(user_id) WHERE u.user_id=?
            """, actor(auth));
    }

    public record Phone(String phone, String code) {}

    @PostMapping("/request-phone-verification")
    @Transactional
    public Map<String,Object> request(@RequestHeader("Authorization") String auth, @RequestBody Phone input) {
        int id = actor(auth);
        if (input.phone() == null || !input.phone().matches("[+][1-9][0-9]{7,14}"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String code = "%06d".formatted(random.nextInt(1000000));
        int updated = db.update("""
            INSERT INTO verified_contacts(user_id,pending_phone,code_hash,attempts,sent_at,expires_at)
            VALUES (?,?,?,0,now(),now()+interval '5 minutes')
            ON CONFLICT(user_id) DO UPDATE SET pending_phone=EXCLUDED.pending_phone,
              code_hash=EXCLUDED.code_hash, attempts=0, sent_at=now(), expires_at=EXCLUDED.expires_at
            WHERE verified_contacts.sent_at IS NULL OR verified_contacts.sent_at <= now()-interval '60 seconds'
            """, id, input.phone(), JwtTokenService.hash(id + ":" + input.phone() + ":" + code));
        if (updated == 0) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        return deliver("sms", input.phone(), "PHONE_VERIFY", code);
    }

    @PostMapping("/verify-phone")
    public Map<String,Boolean> verify(@RequestHeader("Authorization") String auth, @RequestBody Phone input) {
        int id = actor(auth);
        if (input.code() == null || !input.code().matches("[0-9]{6}"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String hash = JwtTokenService.hash(id + ":" + input.phone() + ":" + input.code());
        var result = db.query("""
            UPDATE verified_contacts SET attempts=attempts+1,
              verified_phone=CASE WHEN code_hash=? THEN pending_phone ELSE verified_phone END,
              code_hash=CASE WHEN code_hash=? THEN NULL ELSE code_hash END
            WHERE user_id=? AND pending_phone=? AND attempts<5 AND code_hash IS NOT NULL AND expires_at>now()
            RETURNING code_hash IS NULL
            """, (rs,n)->rs.getBoolean(1), hash, hash, id, input.phone());
        if (!result.contains(true)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return Map.of("verified", true);
    }
}
