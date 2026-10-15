package com.retailcare.identity.permission;

import com.retailcare.identity.role.ResourceNotFoundException;
import com.retailcare.identity.user.DuplicateUserException;
import com.retailcare.identity.model.CreatePermissionRequest;
import com.retailcare.identity.model.Permission;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class PermissionService {

    private final PermissionRepository permissionRepository;

    public PermissionService(PermissionRepository permissionRepository) {
        this.permissionRepository = permissionRepository;
    }

    @Transactional(readOnly = true)
    public List<Permission> list() {
        return permissionRepository.findAll().stream().map(this::toModel).toList();
    }

    @Transactional
    public Permission create(CreatePermissionRequest request) {
        if (permissionRepository.existsByPermissionName(request.getPermissionName())) {
            throw new DuplicateUserException("Permission name already exists");
        }
        return toModel(permissionRepository.save(new PermissionEntity(request.getPermissionName())));
    }

    @Transactional(readOnly = true)
    public Permission get(Integer permissionId) {
        return permissionRepository.findById(permissionId).map(this::toModel).orElse(null);
    }

    @Transactional
    public Permission update(Integer permissionId, CreatePermissionRequest request) {
        PermissionEntity permission = permissionRepository.findById(permissionId)
                .orElseThrow(() -> new ResourceNotFoundException("Permission not found"));
        permissionRepository.findByPermissionName(request.getPermissionName())
                .filter(existing -> !existing.getPermissionId().equals(permissionId))
                .ifPresent(existing -> { throw new DuplicateUserException("Permission name already exists"); });
        permission.update(request.getPermissionName());
        return toModel(permission);
    }

    @Transactional
    public void delete(Integer permissionId) {
        PermissionEntity permission = permissionRepository.findById(permissionId)
                .orElseThrow(() -> new ResourceNotFoundException("Permission not found"));
        permissionRepository.delete(permission);
        permissionRepository.flush();
    }

    private Permission toModel(PermissionEntity permission) {
        return new Permission(permission.getPermissionId(), permission.getPermissionName());
    }
}
