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
import org.springframework.transaction.annotation.Transactional;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.Locale;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/auth")
public class AuthController {
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RoleRepository roleRepository;
    private final JwtTokenService tokens;
    private final AuthTokenStore tokenStore;
    private final ContactVerification contacts;

    public AuthController(UserRepository userRepository, PasswordEncoder passwordEncoder, RoleRepository roleRepository,
                          JwtTokenService tokens, AuthTokenStore tokenStore,
                          ContactVerification contacts) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.roleRepository = roleRepository;
        this.tokens = tokens;
        this.tokenStore = tokenStore;
        this.contacts = contacts;
    }

    private int sessionOwner(HttpServletRequest request) {
        var header=request.getHeader(HttpHeaders.AUTHORIZATION);
        var claims=header!=null && header.startsWith("Bearer ") ? tokens.verify(header.substring(7),"access") : null;
        if (claims==null) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return Integer.parseInt(claims.get("sub").toString());
    }

    @org.springframework.web.bind.annotation.GetMapping("/sessions")
    public java.util.List<Map<String,Object>> sessions(HttpServletRequest request) {
        return tokenStore.sessions(sessionOwner(request));
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/sessions/{jti}")
    public ResponseEntity<Void> revokeSession(HttpServletRequest request,@org.springframework.web.bind.annotation.PathVariable String jti) {
        tokenStore.revokeSession(sessionOwner(request),jti);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        if (request == null || request.username() == null || request.username().trim().length() < 3
                || request.email() == null || !EMAIL.matcher(request.email().trim()).matches()
                || request.password() == null || request.password().trim().length() < 8) {
            return ResponseEntity.badRequest().body("Username, email and password are invalid");
        }
        String username = request.username().trim();
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByUsername(username) || userRepository.existsByEmail(email)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body("Username or email already exists");
        }
        RoleEntity customerRole = roleRepository.findByRoleName("CUSTOMER")
                .orElseThrow(() -> new IllegalStateException("CUSTOMER role is not configured"));
        UserEntity user = userRepository.save(new UserEntity(customerRole, username,
                email, passwordEncoder.encode(request.password())));
        return ResponseEntity.status(HttpStatus.CREATED).body(issue(user));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        if (request == null || request.username() == null || request.password() == null) return ResponseEntity.badRequest().build();
        UserEntity user = userRepository.findByUsername(request.username().trim())
                .filter(candidate -> "ACTIVE".equalsIgnoreCase(candidate.getStatus()))
                .orElse(null);
        if (user == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(issue(user));
    }

    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(@RequestBody RefreshRequest request) {
        if (request == null || request.refreshToken() == null) return ResponseEntity.badRequest().build();
        var claims = tokens.verify(request.refreshToken(), "refresh");
        var stored = claims == null ? Optional.<AuthTokenStore.RefreshToken>empty()
                : tokenStore.consumeRefresh(JwtTokenService.hash(request.refreshToken()));
        if (claims == null || stored.isEmpty() || !stored.get().jti().equals(String.valueOf(claims.get("jti")))) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Refresh token is invalid or revoked"));
        }
        UserEntity user = userRepository.findById(stored.get().userId()).orElse(null);
        if (user == null || !"ACTIVE".equalsIgnoreCase(user.getStatus())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Account is inactive"));
        }
        return ResponseEntity.ok(issue(user));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestBody(required = false) RefreshRequest request) {
        if (request != null && request.refreshToken() != null) tokenStore.revokeRefresh(JwtTokenService.hash(request.refreshToken()));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/revoke")
    public ResponseEntity<?> revoke(@RequestBody(required = false) RevokeRequest request, HttpServletRequest httpRequest) {
        String authorization = httpRequest.getHeader(HttpHeaders.AUTHORIZATION);
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        var claims = tokens.verify(authorization.substring(7).trim(), "access");
        if (claims == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        int callerId = Integer.parseInt(claims.get("sub").toString());
        int callerRole = Integer.parseInt(claims.get("role_id").toString());
        int targetId = request == null || request.userId() == null ? callerId : request.userId();
        if (callerRole != 1 && targetId != callerId) return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        tokenStore.revokeAll(targetId);
        return ResponseEntity.noContent().build();
    }

    @Transactional
    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody ForgotPasswordRequest request) {
        if (request == null || request.email() == null || request.email().isBlank()) return ResponseEntity.badRequest().build();
        var user = userRepository.findByEmailIgnoreCase(request.email().trim());
        String token = UUID.randomUUID().toString();
        var issued = user.filter(value -> tokenStore.saveAction(value.getUserId(), "PASSWORD_RESET", JwtTokenService.hash(token), LocalDateTime.now().plusMinutes(30)));
        if (user.isPresent() && issued.isEmpty()) return ResponseEntity.ok(Map.of("message", "Request accepted"));
        return ResponseEntity.ok(contacts.deliver("email", issued.map(UserEntity::getEmail).orElse(null), "PASSWORD_RESET", token));
    }

    @Transactional
    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody ResetPasswordRequest request) {
        if (request == null || request.token() == null || request.newPassword() == null || request.newPassword().trim().length() < 8) return ResponseEntity.badRequest().body("New password must contain at least 8 characters");
        Optional<Integer> userId = tokenStore.consumeAction("PASSWORD_RESET", JwtTokenService.hash(request.token()));
        if (userId.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Reset token is invalid or expired");
        UserEntity user = userRepository.findById(userId.get()).orElseThrow();
        user.changePassword(passwordEncoder.encode(request.newPassword())); userRepository.save(user); tokenStore.revokeAll(user.getUserId());
        return ResponseEntity.ok(Map.of("message", "Password reset successfully"));
    }

    @Transactional
    @PostMapping("/verify-email")
    public ResponseEntity<?> verifyEmail(@RequestBody VerifyEmailRequest request) {
        if (request == null || request.token() == null) return ResponseEntity.badRequest().build();
        Optional<Integer> userId = tokenStore.consumeAction("EMAIL_VERIFY", JwtTokenService.hash(request.token()));
        if (userId.isEmpty()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Verification token is invalid or expired");
        contacts.confirmEmail(userId.get());
        return ResponseEntity.ok(Map.of("message", "Email verified", "userId", userId.get()));
    }

    @Transactional
    @PostMapping("/request-email-verification")
    public ResponseEntity<?> requestEmailVerification(@RequestBody ForgotPasswordRequest request) {
        if (request == null || request.email() == null || request.email().isBlank()) return ResponseEntity.badRequest().build();
        var user = userRepository.findByEmailIgnoreCase(request.email().trim());
        String token = UUID.randomUUID().toString();
        var issued = user.filter(value -> tokenStore.saveAction(value.getUserId(), "EMAIL_VERIFY", JwtTokenService.hash(token), LocalDateTime.now().plusHours(24)));
        if (user.isPresent() && issued.isEmpty()) return ResponseEntity.ok(Map.of("message", "Request accepted"));
        return ResponseEntity.ok(contacts.deliver("email", issued.map(UserEntity::getEmail).orElse(null), "EMAIL_VERIFY", token));
    }

    private LoginResponse issue(UserEntity user) {
        var access = tokens.accessToken(user.getUserId(), user.getRole().getRoleId());
        var refresh = tokens.refreshToken(user.getUserId(), user.getRole().getRoleId());
        tokenStore.saveRefresh(refresh.jti(), user.getUserId(), JwtTokenService.hash(refresh.value()), LocalDateTime.now().plusSeconds(refresh.expiresAt() - java.time.Instant.now().getEpochSecond()));
        return new LoginResponse(user.getUserId(), user.getRole().getRoleId(), user.getUsername(), user.getEmail(), user.getStatus(), access.value(), refresh.value(), tokens.accessSeconds());
    }



    public record LoginRequest(String username, String password) { }
    public record RegisterRequest(String username, String email, String password) { }
    public record LoginResponse(Integer userId, Integer roleId, String username, String email, String status, String accessToken, String refreshToken, long expiresIn) { }
    public record RefreshRequest(String refreshToken) { }
    public record RevokeRequest(Integer userId) { }
    public record ForgotPasswordRequest(String email) { }
    public record ResetPasswordRequest(String token, String newPassword) { }
    public record VerifyEmailRequest(String token) { }
}
