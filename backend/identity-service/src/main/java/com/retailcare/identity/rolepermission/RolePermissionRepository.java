package com.retailcare.identity.rolepermission;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RolePermissionRepository extends JpaRepository<RolePermissionEntity, RolePermissionId> {

    List<RolePermissionEntity> findByRoleRoleId(Integer roleId);

    boolean existsByRoleRoleIdAndPermissionPermissionId(Integer roleId, Integer permissionId);
}
