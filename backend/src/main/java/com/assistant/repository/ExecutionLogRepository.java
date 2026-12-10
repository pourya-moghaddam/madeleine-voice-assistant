package com.assistant.repository;

import com.assistant.model.ExecutionLog;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ExecutionLogRepository extends MongoRepository<ExecutionLog, String> {
    List<ExecutionLog> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
