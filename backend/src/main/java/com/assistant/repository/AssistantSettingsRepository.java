package com.assistant.repository;

import com.assistant.model.AssistantSettings;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface AssistantSettingsRepository extends MongoRepository<AssistantSettings, String> {
}
