package com.retailcare.inventory.controller;

import com.retailcare.inventory.service.ResourceCrudService;
import com.retailcare.inventory.service.ResourceCrudService.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/warehouses")
public class InventoryResourceController {

    private final ResourceCrudService crudService;

    public InventoryResourceController(ResourceCrudService crudService) {
        this.crudService = crudService;
    }

    @GetMapping
    public List<Map<String, Object>> listWarehouses() {
        return crudService.list(Resource.WAREHOUSE);
    }

    @GetMapping("/{id}")
    public Map<String, Object> getWarehouse(@PathVariable long id) {
        return crudService.get(Resource.WAREHOUSE, id);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createWarehouse(@RequestBody Map<String, Object> body) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(crudService.create(Resource.WAREHOUSE, body));
    }

    @PutMapping("/{id}")
    public Map<String, Object> updateWarehouse(
            @PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.WAREHOUSE, id, body);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteWarehouse(@PathVariable long id) {
        crudService.delete(Resource.WAREHOUSE, id);
        return ResponseEntity.noContent().build();
    }
}
