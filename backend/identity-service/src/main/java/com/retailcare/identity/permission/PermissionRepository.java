package com.retailcare.identity.permission;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface PermissionRepository extends JpaRepository<PermissionEntity, Integer> {

    boolean existsByPermissionName(String permissionName);

    Optional<PermissionEntity> findByPermissionName(String permissionName);
}
