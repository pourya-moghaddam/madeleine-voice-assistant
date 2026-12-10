package com.assistant.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Audit log of every voice/text command processed by the assistant.
 * Uses a MongoDB TTL index to automatically expire logs older than 30 days.
 */
@Data
@Document(collection = "execution_logs")
public class ExecutionLog {

    public enum Status {
        SUCCESS,
        FAILED,
        PENDING_CONFIRMATION,
        CANCELLED,
        CONVERSATIONAL
    }

    @Id
    private String id;

    private String source; // "TEXT" or "VOICE"
    private String transcript;
    private String matchedRoutineId;
    private String matchedRoutineName;
    private Map<String, String> extractedArgs = new HashMap<>();
    private Status status;
    private List<StepExecutionResult> stepResults = new ArrayList<>();
    private String assistantReply;
    private long durationMs;

    @Indexed(expireAfter = "30d")
    private Instant createdAt = Instant.now();

    public void setExtractedArgs(Map<String, String> extractedArgs) {
        this.extractedArgs = extractedArgs != null ? extractedArgs : new HashMap<>();
    }

    public void setStepResults(List<StepExecutionResult> stepResults) {
        this.stepResults = stepResults != null ? stepResults : new ArrayList<>();
    }
}
