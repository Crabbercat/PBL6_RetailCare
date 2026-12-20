package com.retailcare.repair.payment;

import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.repairrecord.RepairRecord;
import com.retailcare.repair.repairrecord.RepairRecordRepository;
import com.retailcare.repair.servicerequest.SalesDeviceClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class RepairPaymentService {
    private final RepairPaymentRepository payments;
    private final RepairRecordRepository records;
    private final SalesDeviceClient salesDevices;

    @Transactional
    public RepairPaymentResponse pay(Long repairId, RepairPaymentRequest request, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw ApiException.validation("Idempotency-Key là bắt buộc", "idempotency_key");
        }
        RepairRecord record = records.findById(repairId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy phiếu sửa chữa"));
        salesDevices.requireCustomerOwnership(record.getCustomerId());
        if (!request.customerId().equals(record.getCustomerId())) {
            throw ApiException.forbidden("Khách hàng không sở hữu phiếu sửa chữa này");
        }
        var previous = payments.findByRepairRecordRepairIdAndIdempotencyKey(repairId, idempotencyKey);
        if (previous.isPresent()) return RepairPaymentResponse.from(previous.get());
        BigDecimal cost = record.getCost() == null ? BigDecimal.ZERO : record.getCost();
        BigDecimal paid = payments.findByRepairRecordRepairIdOrderByCreatedAtAsc(repairId).stream()
                .filter(payment -> payment.getStatus() == RepairPayment.Status.SUCCESS)
                .map(RepairPayment::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (request.amount().compareTo(cost.subtract(paid)) > 0) {
            throw ApiException.validation("Số tiền thanh toán vượt quá chi phí sửa chữa", "amount");
        }
        if (request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw ApiException.validation("Số tiền thanh toán phải lớn hơn 0", "amount");
        }
        RepairPayment payment = payments.save(new RepairPayment(record, request.customerId(), request.amount(), idempotencyKey));
        return RepairPaymentResponse.from(payment);
    }

    public List<RepairPaymentResponse> list(Long repairId, Long customerId) {
        RepairRecord record = records.findById(repairId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy phiếu sửa chữa"));
        salesDevices.requireCustomerOwnership(record.getCustomerId());
        if (customerId != null && !customerId.equals(record.getCustomerId())) {
            throw ApiException.forbidden("Khách hàng không sở hữu phiếu sửa chữa này");
        }
        return payments.findByRepairRecordRepairIdOrderByCreatedAtAsc(repairId).stream()
                .map(RepairPaymentResponse::from).toList();
    }
}
