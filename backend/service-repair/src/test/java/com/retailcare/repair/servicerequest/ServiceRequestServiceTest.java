package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.CreateServiceRequestItemCommand;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import com.retailcare.repair.api.model.ServiceRequestItemResult;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.idempotency.IdempotencyService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mapstruct.factory.Mappers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.AdditionalAnswers.returnsFirstArg;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ServiceRequestServiceTest {

    private static final long REQUEST_ID = 1001L;
    private static final long CUSTOMER = 42L;

    @Mock
    private ServiceRequestRepository repository;
    @Mock
    private IdempotencyService idempotency;

    private ServiceRequestService service;

    @BeforeEach
    void setUp() {
        service = new ServiceRequestService(repository, Mappers.getMapper(ServiceRequestMapper.class), idempotency);
    }

    @Test
    void createReceivesEveryItemAsItsOwnRepairRecord() {
        when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        when(repository.save(any())).thenAnswer(returnsFirstArg());

        ServiceRequestResult result = service.create(UUID.randomUUID(), new CreateServiceRequestCommand(7L, CUSTOMER,
                "Máy không lên nguồn", List.of(new CreateServiceRequestItemCommand(1503L, "Vỏ trầy"),
                new CreateServiceRequestItemCommand(1504L, "Màn hình nứt"))));

        assertThat(result.getCustomerId()).isEqualTo(CUSTOMER);
        assertThat(result.getCreatedBy()).isEqualTo(7L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getVariantId).containsExactly(1503L, 1504L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getStatus)
                .containsOnly(ServiceRequestItemResult.StatusEnum.RECEIVED);
    }

    @Test
    void customerReadsOnlyOwnRequests() {
        when(repository.findById(REQUEST_ID)).thenReturn(Optional.of(new ServiceRequest(CUSTOMER, 7L, "Máy không lên nguồn")));

        assertThat(service.get(REQUEST_ID, CUSTOMER).getCustomerId()).isEqualTo(CUSTOMER);
        assertThat(service.get(REQUEST_ID, null).getCustomerId()).isEqualTo(CUSTOMER);
        assertThatThrownBy(() -> service.get(REQUEST_ID, 43L)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.FORBIDDEN));
    }

    @Test
    void missingRequestIsNotFound() {
        assertThatThrownBy(() -> service.get(REQUEST_ID, null)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(CodeEnum.NOT_FOUND));
    }
}
