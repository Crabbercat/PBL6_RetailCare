package com.retailcare.identity.user;

import com.retailcare.identity.auth.AuthTokenStore;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class AccountStatusController {
    private final UserRepository users;
    private final AuthTokenStore tokens;

    public AccountStatusController(UserRepository users, AuthTokenStore tokens) {
        this.users = users;
        this.tokens = tokens;
    }

    public record Change(Boolean active) {}

    @PatchMapping("/api/v1/users/{id}/status")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void change(@RequestAttribute("roleId") int role, @RequestAttribute("userId") int actor,
                       @PathVariable int id, @RequestBody Change change) {
        if (role != 1 || actor == id) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (change.active() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var user = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!java.util.Set.of("ACTIVE", "INACTIVE").contains(user.getStatus()))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        user.setActive(change.active());
        if (!change.active()) tokens.revokeAll(id);
    }
}
