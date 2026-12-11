package com.assistant.model;

import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Data
@NoArgsConstructor
@Document(collection = "memories")
public class UserMemory {

    @Id
    private String id;

    private String content;
    private String category = "fact";
    private String characterId;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();
}
