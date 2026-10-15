package com.retailcare.identity.role;

import com.retailcare.identity.user.DuplicateUserException;
import com.retailcare.identity.user.RoleEntity;
import com.retailcare.identity.user.RoleRepository;
import com.retailcare.identity.model.CreateRoleRequest;
import com.retailcare.identity.model.Role;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class RoleService {

    private final RoleRepository roleRepository;

    public RoleService(RoleRepository roleRepository) {
        this.roleRepository = roleRepository;
    }

    @Transactional(readOnly = true)
    public List<Role> list() {
        return roleRepository.findAll().stream().map(this::toModel).toList();
    }

    @Transactional
    public Role create(CreateRoleRequest request) {
        if (roleRepository.existsByRoleName(request.getRoleName())) {
            throw new DuplicateUserException("Role name already exists");
        }
        return toModel(roleRepository.save(new RoleEntity(request.getRoleName(), request.getDescription())));
    }

    @Transactional(readOnly = true)
    public Role get(Integer roleId) {
        return roleRepository.findById(roleId).map(this::toModel).orElse(null);
    }

    @Transactional
    public Role update(Integer roleId, CreateRoleRequest request) {
        RoleEntity role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found"));
        roleRepository.findByRoleName(request.getRoleName())
                .filter(existing -> !existing.getRoleId().equals(roleId))
                .ifPresent(existing -> { throw new DuplicateUserException("Role name already exists"); });
        role.update(request.getRoleName(), request.getDescription());
        return toModel(role);
    }

    @Transactional
    public void delete(Integer roleId) {
        RoleEntity role = roleRepository.findById(roleId)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found"));
        roleRepository.delete(role);
        roleRepository.flush();
    }

    private Role toModel(RoleEntity role) {
        return new Role(role.getRoleId(), role.getRoleName()).description(role.getDescription());
    }
}
