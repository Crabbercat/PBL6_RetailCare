package com.retailcare.identity.user;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<UserEntity, Integer> {

	boolean existsByUsername(String username);

	java.util.Optional<UserEntity> findByEmailIgnoreCase(String email);

	boolean existsByEmail(String email);

	java.util.Optional<UserEntity> findByUsername(String username);
}
