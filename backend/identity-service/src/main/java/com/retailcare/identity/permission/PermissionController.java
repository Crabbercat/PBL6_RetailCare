package com.retailcare.identity.permission;

import com.retailcare.identity.api.PermissionsApi;
import com.retailcare.identity.model.CreatePermissionRequest;
import com.retailcare.identity.model.Permission;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class PermissionController implements PermissionsApi {

    private final PermissionService permissionService;

    public PermissionController(PermissionService permissionService) {
        this.permissionService = permissionService;
    }

    @Override
    public ResponseEntity<Permission> createPermission(CreatePermissionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(permissionService.create(request));
    }

    @Override
    public ResponseEntity<Void> deletePermission(Integer permissionId) {
        permissionService.delete(permissionId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Permission> getPermissionById(Integer permissionId) {
        Permission permission = permissionService.get(permissionId);
        return permission == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(permission);
    }

    @Override
    public ResponseEntity<List<Permission>> listPermissions() {
        return ResponseEntity.ok(permissionService.list());
    }

    @Override
    public ResponseEntity<Permission> updatePermission(Integer permissionId, CreatePermissionRequest request) {
        return ResponseEntity.ok(permissionService.update(permissionId, request));
    }
}
