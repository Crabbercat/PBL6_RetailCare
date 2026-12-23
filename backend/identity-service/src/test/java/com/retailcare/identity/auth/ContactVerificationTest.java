package com.retailcare.identity.auth;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ContactVerificationTest {
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final JwtTokenService jwt = mock(JwtTokenService.class);
    private final ContactVerification service = new ContactVerification(db, jwt, "", "", "", false);

    @Test void noRelayDoesNotExposeSecrets() {
        assertThatThrownBy(() -> service.deliver("email", "demo@example.com", "PASSWORD_RESET", "secret"))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(new ContactVerification(db, jwt, "", "", "", true)
                .deliver("sms", "+84912345678", "PHONE_VERIFY", "123456"))
                .containsEntry("devToken", "123456");
    }

    @Test void phoneRequiresAuthenticatedUserAndInternationalNumber() {
        assertThatThrownBy(() -> service.request("", new ContactVerification.Phone("+84912345678", null)))
                .isInstanceOf(ResponseStatusException.class);
        when(jwt.verify("test","access")).thenReturn(Map.of("sub","7"));
        assertThatThrownBy(() -> service.request("Bearer test", new ContactVerification.Phone("12", null)))
                .isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(db);
    }

    @Test void repeatedRequestIsRateLimited() {
        when(jwt.verify("test","access")).thenReturn(Map.of("sub","7"));
        assertThatThrownBy(() -> service.request("Bearer test", new ContactVerification.Phone("+84912345678", null)))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode().value()).isEqualTo(429));
    }
}
