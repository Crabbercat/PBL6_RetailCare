package com.retailcare.identity.auth;

import com.retailcare.identity.user.RoleRepository;
import com.retailcare.identity.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AuthControllerTest {
    @Test
    void refreshRejectsARevokedOrAlreadyRotatedToken() {
        UserRepository users = mock(UserRepository.class);
        PasswordEncoder passwords = mock(PasswordEncoder.class);
        RoleRepository roles = mock(RoleRepository.class);
        JwtTokenService tokens = mock(JwtTokenService.class);
        AuthTokenStore store = mock(AuthTokenStore.class);
        AuthController controller = new AuthController(users, passwords, roles, tokens, store, mock(ContactVerification.class));

        when(tokens.verify("refresh-token", "refresh"))
                .thenReturn(Map.of("jti", "jti-1", "sub", "7", "role_id", 4, "type", "refresh"));
        when(store.consumeRefresh(JwtTokenService.hash("refresh-token"))).thenReturn(Optional.empty());

        var response = controller.refresh(new AuthController.RefreshRequest("refresh-token"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).hasToString("{message=Refresh token is invalid or revoked}");
    }

    @Test
    void registerRejectsMalformedEmailAndShortPassword() {
        AuthController controller = new AuthController(mock(UserRepository.class), mock(PasswordEncoder.class),
                mock(RoleRepository.class), mock(JwtTokenService.class), mock(AuthTokenStore.class), mock(ContactVerification.class));

        var response = controller.register(new AuthController.RegisterRequest("customer", "not-an-email", "short"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
