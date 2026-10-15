package com.retailcare.identity.rolepermission;

import com.retailcare.identity.permission.PermissionEntity;
import com.retailcare.identity.permission.PermissionRepository;
import com.retailcare.identity.role.ResourceNotFoundException;
import com.retailcare.identity.user.RoleEntity;
import com.retailcare.identity.user.RoleRepository;
import com.retailcare.identity.model.Permission;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class RolePermissionService {

    private final RolePermissionRepository rolePermissionRepository;
    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;

    public RolePermissionService(RolePermissionRepository rolePermissionRepository,
                                  RoleRepository roleRepository,
                                  PermissionRepository permissionRepository) {
        this.rolePermissionRepository = rolePermissionRepository;
        this.roleRepository = roleRepository;
        this.permissionRepository = permissionRepository;
    }

    @Transactional(readOnly = true)
    public List<Permission> list(Integer roleId) {
        roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found"));
        return rolePermissionRepository.findByRoleRoleId(roleId).stream()
                .map(RolePermissionEntity::getPermission)
                .map(permission -> new Permission(permission.getPermissionId(), permission.getPermissionName()))
                .toList();
    }

    @Transactional
    public void assign(Integer roleId, Integer permissionId) {
        RoleEntity role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found"));
        PermissionEntity permission = permissionRepository.findById(permissionId)
                .orElseThrow(() -> new ResourceNotFoundException("Permission not found"));
        if (!rolePermissionRepository.existsByRoleRoleIdAndPermissionPermissionId(roleId, permissionId)) {
            rolePermissionRepository.save(new RolePermissionEntity(role, permission));
        }
    }

    @Transactional
    public void remove(Integer roleId, Integer permissionId) {
        RolePermissionId id = new RolePermissionId(roleId, permissionId);
        if (rolePermissionRepository.existsById(id)) {
            rolePermissionRepository.deleteById(id);
        }
    }
}
