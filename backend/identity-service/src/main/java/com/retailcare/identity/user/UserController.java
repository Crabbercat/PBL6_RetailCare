package com.retailcare.identity.user;

import com.retailcare.identity.api.UsersApi;
import com.retailcare.identity.model.CreateUserRequest;
import com.retailcare.identity.model.User;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class UserController implements UsersApi {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @Override
    public ResponseEntity<List<User>> listUsers() {
        return ResponseEntity.ok(userService.listUsers());
    }

    @Override
    public ResponseEntity<User> createUser(CreateUserRequest createUserRequest) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(userService.createUser(createUserRequest));
    }

    @Override
    public ResponseEntity<User> getUserById(Integer userId) {
        User user = userService.getUserById(userId);
        return user == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(user);
    }
}
