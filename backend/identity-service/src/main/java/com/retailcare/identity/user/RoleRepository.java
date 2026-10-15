package com.retailcare.identity.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface RoleRepository extends JpaRepository<RoleEntity, Integer> {

	boolean existsByRoleName(String roleName);

	Optional<RoleEntity> findByRoleName(String roleName);
}
