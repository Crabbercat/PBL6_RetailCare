package com.retailcare.identity.user;

import com.retailcare.identity.model.CreateUserRequest;
import com.retailcare.identity.model.User;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZoneOffset;
import java.util.List;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    public UserService(UserRepository userRepository, RoleRepository roleRepository,
                       PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public List<User> listUsers() {
        return userRepository.findAll().stream()
                .map(this::toApiModel)
                .toList();
    }

    @Transactional
    public User createUser(CreateUserRequest request) {
        if (userRepository.existsByUsername(request.getUsername())) {
            throw new DuplicateUserException("Username already exists");
        }
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new DuplicateUserException("Email already exists");
        }

        RoleEntity role = roleRepository.findById(request.getRoleId())
                .orElseThrow(() -> new IllegalArgumentException("Role not found"));
        UserEntity savedUser = userRepository.save(new UserEntity(
                role,
                request.getUsername(),
                request.getEmail(),
                passwordEncoder.encode(request.getPassword())));
        return toApiModel(savedUser);
    }

    @Transactional(readOnly = true)
    public User getUserById(Integer userId) {
        return userRepository.findById(userId)
                .map(this::toApiModel)
                .orElse(null);
    }

    private User toApiModel(UserEntity user) {
        return new User(
                user.getUserId(),
                user.getRole().getRoleId(),
                user.getUsername(),
                user.getEmail(),
                user.getStatus(),
                user.getCreatedAt().atOffset(ZoneOffset.UTC));
    }
}
