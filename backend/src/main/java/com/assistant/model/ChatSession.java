package com.assistant.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Data
@Document(collection = "chat_sessions")
public class ChatSession {

    @Id
    private String id;

    private String title = "New Chat";
    private List<ChatMessageEntry> messages = new ArrayList<>();
    private Instant createdAt = Instant.now();

    @Indexed
    private Instant updatedAt = Instant.now();

    @Data
    public static class ChatMessageEntry {
        private String id;
        private String role; // "user" | "assistant"
        private String text;
        private String source; // "TEXT" | "VOICE"
        private String matchedRoutine;
        private ExecutionLog.Status status;
        private Map<String, String> extractedArgs;
        private List<StepExecutionResult> stepResults;
        private long durationMs;
        private Instant createdAt = Instant.now();
    }

    public void setMessages(List<ChatMessageEntry> messages) {
        this.messages = messages != null ? messages : new ArrayList<>();
    }
}
