package com.retailcare.repair.servicerequest;

import com.retailcare.repair.api.model.ServiceRequestItemResult;
import com.retailcare.repair.api.model.ServiceRequestResult;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

import java.util.List;

@Mapper
public interface ServiceRequestMapper {

    ServiceRequestResult toResult(ServiceRequest request);

    List<ServiceRequestResult> toResults(List<ServiceRequest> requests);

    @Mapping(target = "repairId", source = "repairRecord.repairId")
    @Mapping(target = "technicianId", source = "repairRecord.technicianId")
    @Mapping(target = "status", source = "repairRecord.status")
    @Mapping(target = "handedOverAt", source = "repairRecord.handedOverAt")
    ServiceRequestItemResult toResult(ServiceRequestItem item);
}
