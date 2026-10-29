package com.retailcare.identity.auth;

import com.retailcare.identity.user.UserEntity;
import com.retailcare.identity.user.UserRepository;
import com.retailcare.identity.user.RoleEntity;
import com.retailcare.identity.user.RoleRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
public class AuthController {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RoleRepository roleRepository;

    public AuthController(UserRepository userRepository, PasswordEncoder passwordEncoder, RoleRepository roleRepository) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.roleRepository = roleRepository;
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        if (request.username() == null || request.username().trim().length() < 3
                || request.email() == null || request.email().isBlank()
                || request.password() == null || request.password().length() < 8) {
            return ResponseEntity.badRequest().body("Username, email and password are invalid");
        }
        if (userRepository.existsByUsername(request.username().trim())
                || userRepository.existsByEmail(request.email().trim())) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body("Username or email already exists");
        }
        RoleEntity customerRole = roleRepository.findByRoleName("CUSTOMER")
                .orElseThrow(() -> new IllegalStateException("CUSTOMER role is not configured"));
        UserEntity user = userRepository.save(new UserEntity(customerRole, request.username().trim(),
                request.email().trim(), passwordEncoder.encode(request.password())));
        return ResponseEntity.status(HttpStatus.CREATED).body(new LoginResponse(user.getUserId(),
                customerRole.getRoleId(), user.getUsername(), user.getEmail(), user.getStatus()));
    }

    @PostMapping("/login")
    public ResponseEntity<LoginResponse> login(@RequestBody LoginRequest request) {
        UserEntity user = userRepository.findByUsername(request.username())
                .filter(candidate -> "ACTIVE".equalsIgnoreCase(candidate.getStatus()))
                .orElse(null);
        if (user == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(new LoginResponse(user.getUserId(), user.getRole().getRoleId(), user.getUsername(), user.getEmail(), user.getStatus()));
    }

    public record LoginRequest(String username, String password) { }
    public record RegisterRequest(String username, String email, String password) { }
    public record LoginResponse(Integer userId, Integer roleId, String username, String email, String status) { }
}
