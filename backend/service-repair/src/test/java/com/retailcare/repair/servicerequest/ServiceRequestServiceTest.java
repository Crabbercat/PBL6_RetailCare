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
    @Mock
    private SalesDeviceClient devices;

    private ServiceRequestService service;

    @BeforeEach
    void setUp() {
        service = new ServiceRequestService(repository, Mappers.getMapper(ServiceRequestMapper.class), idempotency, devices);
    }

    @Test
    void preservesDistinctDevicesWithTheSameVariant() {
        when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        when(repository.save(any())).thenAnswer(returnsFirstArg());
        when(devices.verify(11L, null, CUSTOMER, 1503L))
                .thenReturn(new SalesDeviceClient.VerifiedDevice(11L, "SN-11", "ACTIVE", true));
        when(devices.verify(12L, null, CUSTOMER, 1503L))
                .thenReturn(new SalesDeviceClient.VerifiedDevice(12L, "SN-12", "EXPIRED", false));
        var result = service.create(UUID.randomUUID(), new CreateServiceRequestCommand(7L, CUSTOMER,
                "Two devices", List.of(new CreateServiceRequestItemCommand(1503L, "Broken").unitId(11L),
                new CreateServiceRequestItemCommand(1503L, "Broken").unitId(12L))));
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getUnitId).containsExactly(11L, 12L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getSerialNumber)
                .containsExactly("SN-11", "SN-12");
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getWarrantyCovered)
                .containsExactly(true, false);
        org.mockito.Mockito.verify(devices).verify(11L, null, CUSTOMER, 1503L);
        org.mockito.Mockito.verify(devices).verify(12L, null, CUSTOMER, 1503L);
    }

    @Test
    void refusesToSaveWhenSalesRejectsOwnership() {
        when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        org.mockito.Mockito.doThrow(ApiException.forbidden("Wrong owner"))
                .when(devices).verify(11L, null, CUSTOMER, 1503L);
        assertThatThrownBy(() -> service.create(UUID.randomUUID(), new CreateServiceRequestCommand(7L, CUSTOMER,
                "Device", List.of(new CreateServiceRequestItemCommand(1503L, "Broken").unitId(11L)))))
                .isInstanceOf(ApiException.class);
        org.mockito.Mockito.verifyNoInteractions(repository);
    }

    @Test
    void createReceivesEveryItemAsItsOwnRepairRecord() {
        when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        when(repository.save(any())).thenAnswer(returnsFirstArg());
        when(devices.verify(31L, null, CUSTOMER, 1503L))
                .thenReturn(new SalesDeviceClient.VerifiedDevice(31L, "SN-31", "NONE", false));
        when(devices.verify(32L, null, CUSTOMER, 1504L))
                .thenReturn(new SalesDeviceClient.VerifiedDevice(32L, "SN-32", "ACTIVE", true));

        ServiceRequestResult result = service.create(UUID.randomUUID(), new CreateServiceRequestCommand(7L, CUSTOMER,
                "Máy không lên nguồn", List.of(new CreateServiceRequestItemCommand(1503L, "Vỏ trầy").unitId(31L),
                new CreateServiceRequestItemCommand(1504L, "Màn hình nứt").unitId(32L))));

        assertThat(result.getCustomerId()).isEqualTo(CUSTOMER);
        assertThat(result.getCreatedBy()).isEqualTo(7L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getVariantId).containsExactly(1503L, 1504L);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getStatus)
                .containsOnly(ServiceRequestItemResult.StatusEnum.RECEIVED);
        assertThat(result.getItems()).extracting(ServiceRequestItemResult::getWarrantyStatus)
                .containsExactly("NONE", "ACTIVE");
    }

    @Test
    void requiresADeviceIdentifierForEveryNewRepairItem() {
        assertThatThrownBy(() -> service.create(UUID.randomUUID(), new CreateServiceRequestCommand(
                7L, CUSTOMER, "Unlinked device",
                List.of(new CreateServiceRequestItemCommand(1503L, "Broken")))))
                .isInstanceOfSatisfying(ApiException.class, e ->
                        assertThat(e.result().getCode()).isEqualTo(CodeEnum.VALIDATION_ERROR));
        org.mockito.Mockito.verifyNoInteractions(devices, repository);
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
