package com.retailcare.identity.rolepermission;

import com.retailcare.identity.api.RolePermissionsApi;
import com.retailcare.identity.model.Permission;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class RolePermissionController implements RolePermissionsApi {

    private final RolePermissionService rolePermissionService;

    public RolePermissionController(RolePermissionService rolePermissionService) {
        this.rolePermissionService = rolePermissionService;
    }

    @Override
    public ResponseEntity<Void> assignPermissionToRole(Integer roleId, Integer permissionId) {
        rolePermissionService.assign(roleId, permissionId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<List<Permission>> listRolePermissions(Integer roleId) {
        return ResponseEntity.ok(rolePermissionService.list(roleId));
    }

    @Override
    public ResponseEntity<Void> removePermissionFromRole(Integer roleId, Integer permissionId) {
        rolePermissionService.remove(roleId, permissionId);
        return ResponseEntity.noContent().build();
    }
}
