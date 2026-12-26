package com.example.test_db;
import com.example.test_db.inventory.InventoryOutboxMonitoring;
import com.example.test_db.security.OwnershipGuard;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CustomerResponse;
import com.example.test_db.service.SalesManagementService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest
class CustomerControllerTests {
	@Autowired
	private MockMvc mockMvc;

	@MockBean
	private SalesManagementService salesService;

	@MockBean
	private RabbitTemplate rabbitTemplate;

	@MockBean
	private InventoryOutboxMonitoring inventoryOutboxMonitoring;

	@MockBean
	private OwnershipGuard ownershipGuard;

	@Test
	void getCustomersReturnsCustomerList() throws Exception {
		when(salesService.getCustomers("Nguyen", 1, 20))
				.thenReturn(List.of(new CustomerResponse(1, 12, "Nguyen Van A", "0901234567", null,
						"a@example.com")));

		mockMvc.perform(get("/api/customers").param("keyword", "Nguyen"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].customerId").value(1))
				.andExpect(jsonPath("$[0].fullname").value("Nguyen Van A"));

		verify(salesService).getCustomers("Nguyen", 1, 20);
	}

	@Test
	void createCustomerReturnsCreatedResource() throws Exception {
		when(salesService.createCustomer(any(CustomerRequest.class)))
				.thenReturn(new CustomerResponse(7, null, "Nguyen Van B", "0900000000", null, null));

		mockMvc.perform(post("/api/customers")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"fullname":"Nguyen Van B","phone":"0900000000"}
						"""))
				.andExpect(status().isCreated())
				.andExpect(header().string("Location", "/api/customers/7"))
				.andExpect(jsonPath("$.customerId").value(7));
	}

	@Test
	void createCustomerRejectsMissingRequiredFields() throws Exception {
		mockMvc.perform(post("/api/customers")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"fullname":" "}
						"""))
				.andExpect(status().isBadRequest());

		verify(salesService, org.mockito.Mockito.never()).createCustomer(any(CustomerRequest.class));
	}
}
