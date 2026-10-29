package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.model.RepairHistoryResult;
import com.retailcare.repair.api.model.RepairRecordDetailResult;
import com.retailcare.repair.api.model.RepairRecordResult;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

import java.util.List;

@Mapper
public interface RepairRecordMapper {

    /** The record after a status change, plus the history row that recorded it. */
    @Mapping(target = "repairId", source = "record.repairId")
    @Mapping(target = "itemId", source = "record.item.itemId")
    @Mapping(target = "status", source = "record.status")
    @Mapping(target = "historyId", source = "history.historyId")
    @Mapping(target = "changedAt", source = "history.createdAt")
    RepairRecordResult toResult(RepairRecord record, RepairHistory history);

    @Mapping(target = "itemId", source = "item.itemId")
    RepairRecordDetailResult toDetail(RepairRecord record);

    @Mapping(target = "repairId", source = "repairRecord.repairId")
    RepairHistoryResult toResult(RepairHistory history);

    List<RepairHistoryResult> toResults(List<RepairHistory> history);
}
