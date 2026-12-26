package com.example.test_db;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.List;

import com.example.test_db.controller.OrderItemController;
import com.example.test_db.controller.PaymentController;
import com.example.test_db.controller.ProductUnitController;
import com.example.test_db.controller.WarrantyController;
import com.example.test_db.dto.OrderItemResponse;
import com.example.test_db.dto.PaymentResponse;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.dto.ProductUnitResponse;
import com.example.test_db.dto.ProductUnitStatusRequest;
import com.example.test_db.dto.WarrantyResponse;
import com.example.test_db.service.SalesManagementService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = {
		PaymentController.class,
		ProductUnitController.class,
		WarrantyController.class,
		OrderItemController.class
})
class SalesLookupControllerTests {
	@Autowired
	private MockMvc mockMvc;

	@MockBean
	private SalesManagementService salesService;

	@MockBean
	private RabbitTemplate rabbitTemplate;

	@Test
	void exposesPrioritizedLookupAndStatusRoutes() throws Exception {
		when(salesService.getPayment(3))
				.thenReturn(new PaymentResponse(3, 8, new BigDecimal("25.00"), "CASH", "PENDING", null));
		when(salesService.getProductUnits(7, "SOLD", 1, 20))
				.thenReturn(List.of(new ProductUnitResponse(4, 2, 7, "SN-4", null, "SOLD")));
		when(salesService.getWarranties(null, 7, "ACTIVE", 1, 20))
				.thenReturn(List.of(new WarrantyResponse(9, 4, "STANDARD", null, null, "ACTIVE")));
		when(salesService.getWarranty(9))
				.thenReturn(new WarrantyResponse(9, 4, "STANDARD", null, null, "ACTIVE"));
		when(salesService.getOrderItem(2))
				.thenReturn(new OrderItemResponse(2, 8, 11, 1,
						new BigDecimal("25.00"), new BigDecimal("25.00")));
		when(salesService.updatePaymentStatus(org.mockito.ArgumentMatchers.eq(3),
				any(PaymentStatusRequest.class)))
				.thenReturn(new PaymentResponse(3, 8, new BigDecimal("25.00"), "CASH", "SUCCESS", null));
		when(salesService.updateProductUnitStatus(org.mockito.ArgumentMatchers.eq("SN-4"),
				any(ProductUnitStatusRequest.class)))
				.thenReturn(new ProductUnitResponse(4, 2, 7, "SN-4", null, "RETURNED"));
		when(salesService.updateWarrantyStatus(org.mockito.ArgumentMatchers.eq(9),
				org.mockito.ArgumentMatchers.eq("SUSPENDED")))
				.thenReturn(new WarrantyResponse(9, 4, "STANDARD", null, null, "SUSPENDED"));

		mockMvc.perform(get("/api/payments/3"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("PENDING"));
		mockMvc.perform(get("/api/product-units").param("customerId", "7").param("status", "SOLD"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].serialNumber").value("SN-4"));
		mockMvc.perform(get("/api/warranties").param("customerId", "7").param("status", "ACTIVE"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].warrantyId").value(9));
		mockMvc.perform(get("/api/warranties/9"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.warrantyId").value(9));
		mockMvc.perform(get("/api/order-items/2"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.orderId").value(8));
		mockMvc.perform(patch("/api/payments/3/status")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"SUCCESS\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("SUCCESS"));
		mockMvc.perform(patch("/api/product-units/SN-4/status")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"RETURNED\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("RETURNED"));
		mockMvc.perform(patch("/api/warranties/9/status")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"SUSPENDED\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("SUSPENDED"));
	}
}
