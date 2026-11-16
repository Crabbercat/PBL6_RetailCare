package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.CreateServiceRequestItemCommand;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import com.retailcare.repair.api.model.ServiceRequestItemResult;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.common.Caller;
import com.retailcare.repair.common.CustomerAccounts;
import com.retailcare.repair.idempotency.IdempotencyService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mapstruct.factory.Mappers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.AdditionalAnswers.returnsFirstArg;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ServiceRequestServiceTest {

    private static final long REQUEST_ID = 1001L;
    private static final long CUSTOMER = 42L;
    private static final long CUSTOMER_USER = 420L;
    private static final CustomerAccounts ACCOUNTS = Map.of(CUSTOMER, CUSTOMER_USER, 43L, 430L)::get;

    @Mock
    private ServiceRequestRepository repository;
    @Mock
    private IdempotencyService idempotency;

    private ServiceRequestService service;

    @BeforeEach
    void setUp() {
        service = new ServiceRequestService(repository, Mappers.getMapper(ServiceRequestMapper.class), idempotency, ACCOUNTS);
    }

    @Test
    void createReceivesEveryItemAsItsOwnRepairRecord() {
        when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        when(repository.save(any())).thenAnswer(returnsFirstArg());

        // created_by in the body is ignored: the creator is the caller
        ServiceRequestResult result = service.create(Caller.technician(7L), UUID.randomUUID(), new CreateServiceRequestCommand(CUSTOMER,
                "Máy không lên nguồn", List.of(new CreateServiceRequestItemCommand(1503L, "Vỏ trầy"),
                new CreateServiceRequestItemCommand(1504L, "Màn hình nứt"))).createdBy(99L));

        assertThat(result.getCustomerId()).isEqualTo(CUSTOMER);
        assertThat(result.getCreatedBy()).isEqualTo(7L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getVariantId).containsExactly(1503L, 1504L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getStatus)
                .containsOnly(ServiceRequestItemResult.StatusEnum.RECEIVED);
    }

    @Test
    void customerReadsOnlyOwnRequests() {
        when(repository.findById(REQUEST_ID)).thenReturn(Optional.of(new ServiceRequest(CUSTOMER, 7L, "Máy không lên nguồn")));

        assertThat(service.get(Caller.customer(CUSTOMER_USER), REQUEST_ID).getCustomerId()).isEqualTo(CUSTOMER);
        assertThat(service.get(Caller.technician(7L), REQUEST_ID).getCustomerId()).isEqualTo(CUSTOMER);
        assertThatThrownBy(() -> service.get(Caller.customer(430L), REQUEST_ID)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.FORBIDDEN));
    }

    @Test
    void missingRequestIsNotFound() {
        assertThatThrownBy(() -> service.get(Caller.technician(7L), REQUEST_ID)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.NOT_FOUND));
    }

    @Test
    void onlyATechnicianCreatesRequests() {
        assertThatThrownBy(() -> service.create(Caller.customer(CUSTOMER_USER), UUID.randomUUID(), new CreateServiceRequestCommand(
                CUSTOMER, "Máy không lên nguồn", List.of(new CreateServiceRequestItemCommand(1503L, "Vỏ trầy")))))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.FORBIDDEN));
        verifyNoInteractions(idempotency, repository);
    }

    @Test
    void customerListsOnlyTheirOwnCustomer() {
        service.list(Caller.customer(CUSTOMER_USER), CUSTOMER);
        verify(repository).findAllOwnedBy(CUSTOMER);

        assertThatThrownBy(() -> service.list(Caller.customer(CUSTOMER_USER), 43L)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.FORBIDDEN));
        assertThatThrownBy(() -> service.list(Caller.customer(CUSTOMER_USER), null)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.VALIDATION_ERROR));
    }

    @Test
    void technicianListsAnyCustomerOrAll() {
        service.list(Caller.technician(7L), 43L);
        verify(repository).findAllOwnedBy(43L);
        service.list(Caller.technician(7L), null);
        verify(repository).findAllOwnedBy(null);
    }
}
