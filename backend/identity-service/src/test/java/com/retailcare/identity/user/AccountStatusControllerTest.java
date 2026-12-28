package com.retailcare.identity.user;

import com.retailcare.identity.auth.AuthTokenStore;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AccountStatusControllerTest {
    private final UserRepository users = mock(UserRepository.class);
    private final AuthTokenStore tokens = mock(AuthTokenStore.class);
    private final AccountStatusController controller = new AccountStatusController(users, tokens);
    private final AccountStatusController.Change disable = new AccountStatusController.Change(false);

    @Test void onlyAdminsMayChangeOtherAccounts() {
        for (int role : new int[]{2,3,4})
            assertThrows(ResponseStatusException.class, () -> controller.change(role, 1, 2, disable));
        assertThrows(ResponseStatusException.class, () -> controller.change(1, 1, 1, disable));
        verifyNoInteractions(users, tokens);
    }

    @Test void disablingRevokesSessionsAndReactivationRestoresStatus() {
        var user = new UserEntity();
        when(users.findById(2)).thenReturn(Optional.of(user));
        controller.change(1, 1, 2, disable);
        assertEquals("INACTIVE", user.getStatus());
        verify(tokens).revokeAll(2);
        controller.change(1, 1, 2, new AccountStatusController.Change(true));
        assertEquals("ACTIVE", user.getStatus());
    }
}
