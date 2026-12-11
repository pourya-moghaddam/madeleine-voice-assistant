package com.assistant.repository;

import com.assistant.model.UserMemory;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface UserMemoryRepository extends MongoRepository<UserMemory, String> {
    List<UserMemory> findAllByOrderByUpdatedAtDesc();

    Optional<UserMemory> findFirstByContentIgnoreCase(String content);
}
