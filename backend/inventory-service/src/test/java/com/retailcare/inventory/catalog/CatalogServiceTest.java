package com.retailcare.inventory.catalog;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CatalogServiceTest {
    @Mock
    CatalogRepository repository;

    @InjectMocks
    CatalogService service;

    @Test
    void savesProductWithItsVariantsAndPrices() {
        when(repository.categoryExists(4)).thenReturn(true);
        when(repository.createProduct(4, "Watch X", null, null, "ACTIVE")).thenReturn(50);
        when(repository.createVariant(50, "WX-1", "Black", null, "ACTIVE", null)).thenReturn(71);
        when(repository.createVariant(50, "WX-2", "White", null, "ACTIVE", null)).thenReturn(72);
        when(repository.products()).thenReturn(List.of(Map.of("product_id", 50)));

        var created = service.create(product(variant(" WX-1 ", "Black", "100"), variant("WX-2", "White", "120")));

        assertEquals(50, created.get("product_id"));
        verify(repository).createPrice(71, new BigDecimal("100"));
        verify(repository).createPrice(72, new BigDecimal("120"));
    }

    @Test
    void savesNothingWhenOneVariantIsInvalid() {
        when(repository.categoryExists(4)).thenReturn(true);

        assertRejected(product());
        assertRejected(product(variant("WX-1", "Black", "100"), variant("WX-2", "White", "-1")));
        assertRejected(product(variant("WX-1", "Black", "100"), variant("wx-1", "White", "120")));
        when(repository.skuExists("USED")).thenReturn(true);
        assertRejected(product(variant("USED", "Black", "100")));

        verify(repository, never()).createProduct(any(), any(), any(), any(), any());
    }

    @Test
    void findsVariantBySku() {
        when(repository.variantsBySku("WX-1")).thenReturn(List.of(Map.of("variant_id", 71)));
        when(repository.variantsBySku("NONE")).thenReturn(List.of());

        assertEquals(71, service.variantBySku(" WX-1 ").get("variant_id"));
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> service.variantBySku("NONE")).getStatusCode().value());
    }

    private void assertRejected(CatalogService.ProductRequest request) {
        assertEquals(400, assertThrows(ResponseStatusException.class, () -> service.create(request)).getStatusCode().value());
    }

    private static CatalogService.ProductRequest product(CatalogService.VariantRequest... variants) {
        return new CatalogService.ProductRequest(4, "Watch X", null, null, null, List.of(variants));
    }

    private static CatalogService.VariantRequest variant(String sku, String name, String price) {
        return new CatalogService.VariantRequest(sku, name, null, new BigDecimal(price), null);
    }
}
