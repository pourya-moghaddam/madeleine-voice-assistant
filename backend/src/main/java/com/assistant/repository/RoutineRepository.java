package com.assistant.repository;

import com.assistant.model.Routine;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface RoutineRepository extends MongoRepository<Routine, String> {
    Optional<Routine> findByNameIgnoreCase(String name);
    List<Routine> findByEnabledTrue();
}
