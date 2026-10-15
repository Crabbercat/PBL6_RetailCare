package com.retailcare.identity.role;

import com.retailcare.identity.api.RolesApi;
import com.retailcare.identity.model.CreateRoleRequest;
import com.retailcare.identity.model.Role;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class RoleController implements RolesApi {

    private final RoleService roleService;

    public RoleController(RoleService roleService) {
        this.roleService = roleService;
    }

    @Override
    public ResponseEntity<Role> createRole(CreateRoleRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(roleService.create(request));
    }

    @Override
    public ResponseEntity<Void> deleteRole(Integer roleId) {
        roleService.delete(roleId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Role> getRoleById(Integer roleId) {
        Role role = roleService.get(roleId);
        return role == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(role);
    }

    @Override
    public ResponseEntity<List<Role>> listRoles() {
        return ResponseEntity.ok(roleService.list());
    }

    @Override
    public ResponseEntity<Role> updateRole(Integer roleId, CreateRoleRequest request) {
        return ResponseEntity.ok(roleService.update(roleId, request));
    }
}
